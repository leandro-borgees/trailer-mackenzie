// Migration 2026-12-25_fonte_catalogo_vinculos sobre a réplica de produção (estoque + ingredientes) + A e B das múltiplas contas.
// Mesmas variáveis do ../estoque (PG_BIN, PG_DEPS). Postgres 17 descartável; não fala com o Supabase.
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const { PG_BIN, PG_DEPS } = process.env;
if (!PG_BIN || !PG_DEPS) { console.error("Defina PG_BIN e PG_DEPS."); process.exit(2); }
const pg = createRequire(join(PG_DEPS, "package.json"))("pg");
const aqui = dirname(fileURLToPath(import.meta.url));
const dir = join(aqui, "..", "estoque", "fixture");
const repo = join(aqui, "..", "..", "..");
const ler = (p) => readFileSync(p, "utf8");
const M = (n) => ler(repo + "/supabase/migrations-aplicadas/" + n);
const porta = 54995;
const dados = mkdtempSync(join(tmpdir(), "fonte-pg-"));
execFileSync(join(PG_BIN, "initdb"), ["-D", dados, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C"], { stdio: "ignore" });
execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dados, "-w", "-l", join(dados, "log.txt"), "-o", `-p ${porta} -c max_connections=40 -c fsync=off`, "start"], { stdio: "ignore" });
process.on("exit", () => {
  try { execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dados, "-m", "immediate", "stop"], { stdio: "ignore" }); } catch {}
  try { rmSync(dados, { recursive: true, force: true }); } catch {}
});
const conectar = async () => { const c = new pg.Client({ host: "127.0.0.1", port: porta, user: "postgres", database: "postgres" }); await c.connect(); await c.query("set statement_timeout = '15s'"); return c; };
const db = await conectar();
const q = async (sql, p = []) => (await db.query(sql, p)).rows;
const um = async (sql, p = []) => Object.values((await q(sql, p))[0] ?? { x: undefined })[0];
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let passou = 0; const falhas = [];
const grupo = (t) => console.log(`\n== ${t}`);
const ok = (nome, cond, obtido = "") => { if (cond) { passou++; console.log("  passou  " + nome); } else { falhas.push(nome); console.log("  FALHOU  " + nome + "  -> " + JSON.stringify(obtido)); } };
const erro = async (f) => { try { await f(); return null; } catch (e) { await db.query("rollback").catch(() => {}); return e.message; } };
const exec = async (sql) => { try { await db.query(sql); } catch (e) { await db.query("rollback").catch(() => {}); throw e; } };

await exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  set check_function_bodies = off;`);
await exec(ler(dir + "/tabelas.sql"));
await exec(ler(dir + "/funcoes.sql"));
await exec(ler(repo + "/supabase/migrations-aplicadas/_backup_ifood_registrar_pedido_antes_estoque.sql"));
const [L, L2, ADM1, P_X, P_Y, P_FICHA] = [1, 2, 3, 10, 11, 12].map(id);
await exec(`
  insert into lojas (id, slug, nome) values ('${L}','loja-a','A'), ('${L2}','loja-b','B');
  insert into loja_config (loja_id, aberto, abertura_automatica) values ('${L}', true, false), ('${L2}', true, false);
  insert into perfis (id, nome, sobrenome, celular) values ('${ADM1}','Adm','Um','1');
  insert into loja_admins values ('${L}','${ADM1}');
  insert into produtos (id, loja_id, nome, preco) values ('${P_X}','${L}','X-Bacon',30), ('${P_Y}','${L}','Batata',10), ('${P_FICHA}','${L}','Com ficha',20);`);
for (const m of ["2026-12-17_estoque.sql", "2026-12-17_estoque_99food.sql", "2026-12-18_estoque_contagem.sql", "2026-12-19_expedicao.sql", "2026-12-20_promocoes_margem.sql", "2026-12-21_frete_margem.sql"]) {
  const e = await erro(() => exec(M(m))); ok(m + " aplica", e === null, e); if (e) process.exit(1);
}
await exec("set check_function_bodies = on;");
for (const m of ["2026-12-22_ingredientes.sql", "2026-12-22_ingredientes_checkout.sql"]) {
  const e = await erro(() => exec(M(m))); ok(m + " aplica", e === null, e); if (e) process.exit(1);
}
// tabelas de integração (resumo da produção antes da A) e assinaturas antigas que a A troca
await exec(`
  create table loja_integracoes (id uuid primary key default gen_random_uuid(), loja_id uuid not null references lojas(id),
    provedor text not null check (provedor in ('ifood','99food')), status text not null, merchant_id text, merchant_nome text,
    auto_confirmar boolean not null default true, criado_em timestamptz not null default now(), unique (loja_id, provedor));
  create unique index uq_loja_integracoes_merchant on loja_integracoes (provedor, merchant_id) where merchant_id is not null;
  create table loja_integracoes_secretas (loja_id uuid not null, provedor text not null, access_token text, refresh_token text, token_expira_em timestamptz, primary key (loja_id, provedor));
  create table ifood_eventos (id text primary key, loja_id uuid not null, pedido_origem_id text, codigo text, evento_json jsonb);
  create table food99_eventos (id uuid primary key default gen_random_uuid(), hash text, loja_id uuid, tipo text, corpo text);
  create table ifood_disputas (id text primary key, loja_id uuid not null, pedido_id uuid, pedido_origem_id text not null, acao text, tipo text, mensagem text, expira_em timestamptz, acao_timeout text, alternativas jsonb, status text default 'pendente');
  do $$ declare f record; begin for f in select oid::regprocedure r from pg_proc where proname in ('food99_registrar_pedido','ifood_atualizar_status','ifood_registrar_saida','food99_atualizar_status','ifood_registrar_disputa') and pronamespace='public'::regnamespace loop execute 'drop function '||f.r; end loop; end $$;
  create function food99_registrar_pedido(p_loja_id uuid, p_pedido jsonb, p_status text) returns uuid language sql as $$ select null::uuid $$;
  create function ifood_atualizar_status(p_loja_id uuid, p_o text, p_s text) returns boolean language sql as $$ select false $$;
  create function ifood_registrar_saida(p_loja_id uuid, p_o text, p_q timestamptz) returns boolean language sql as $$ select false $$;
  create function food99_atualizar_status(p_loja_id uuid, p_o text, p_s text, p_c jsonb default null) returns boolean language sql as $$ select false $$;
  create function ifood_registrar_disputa(p_loja_id uuid, a text, b text, c text, d text, e text, f timestamptz, g text, h jsonb) returns text language sql as $$ select ''::text $$;`);
await exec(`alter table pedidos drop constraint if exists pedidos_origem_check; alter table pedidos add constraint pedidos_origem_check check (origem in ('proprio','ifood','99food','keeta'))`);
const IFB = id(100), IFC = id(101), F99 = id(102);
await exec(`insert into loja_integracoes (id, loja_id, provedor, status, merchant_id, merchant_nome) values
  ('${IFB}','${L}','ifood','conectada','m-burgers','Burgers'), ('${F99}','${L}','99food','conectada',null,'Centro');
  update produtos set ifood_item_id = 'bacon-burgers' where id = '${P_X}';`);
for (const m of ["2026-12-24_multiplas_contas_a.sql", "2026-12-24_multiplas_contas_b.sql"]) {
  const e = await erro(() => exec(M(m))); ok(m + " aplica sobre a réplica", e === null, e); if (e) process.exit(1);
}
await exec(`insert into loja_integracoes (id, loja_id, provedor, status, merchant_id, merchant_nome, nome_curto) values ('${IFC}','${L}','ifood','conectada','m-combos','Combos','Combos');
  update loja_integracoes set nome_curto='Burgers' where id='${IFB}';`);

grupo("C aplica; fonte inicial");
{ const e = await erro(() => exec(M("2026-12-25_fonte_catalogo_vinculos.sql"))); ok("migration C aplica", e === null, e); if (e) process.exit(1); }
// o backfill rodou com 1 conta iFood na hora da A; aqui a segunda já existe, então a fonte só vale se foi marcada antes: marcamos a de Burgers na mão
await exec(`update loja_integracoes set fonte_catalogo = true where id = '${IFB}'`);
ok("só uma fonte por loja (índice parcial)", !!(await erro(() => exec(`update loja_integracoes set fonte_catalogo = true where id = '${IFC}'`))));
const rpc = async (fn, args, cli = db) => { try { const r = await cli.query(`select ${fn}(${args.map((_, i) => "$" + (i + 1)).join(",")}) r`, args); return { data: r.rows[0].r }; } catch (e) { await cli.query("rollback").catch(() => {}); return { error: e.message }; } };
ok("troca esperando a fonte errada é recusada", (await rpc("integracao_definir_fonte_catalogo", [L, IFC, null, null])).error?.includes("fonte_mudou"));
ok("99Food não pode ser fonte", (await rpc("integracao_definir_fonte_catalogo", [L, F99, IFB, null])).error?.includes("conexao_nao_pode_ser_fonte"));
ok("conexão de outra loja não pode ser fonte", (await rpc("integracao_definir_fonte_catalogo", [L2, IFC, null, null])).error !== undefined);
{
  const [c1, c2] = [await conectar(), await conectar()];
  const rs = await Promise.all([rpc("integracao_definir_fonte_catalogo", [L, IFC, IFB, ADM1], c1), rpc("integracao_definir_fonte_catalogo", [L, null, IFB, ADM1], c2)]);
  ok("duas trocas simultâneas partindo da mesma fonte: uma vence, a outra recebe fonte_mudou", rs.filter((r) => r.data).length === 1 && rs.filter((r) => r.error?.includes("fonte_mudou")).length === 1, rs);
  ok("no máximo uma fonte no fim", (await um(`select count(*)::int from loja_integracoes where loja_id='${L}' and fonte_catalogo`)) <= 1);
  ok("troca fica no histórico", (await um(`select count(*)::int from fonte_catalogo_historico where loja_id='${L}'`)) === 1);
  await c1.end(); await c2.end();
  await exec(`update loja_integracoes set fonte_catalogo = false where loja_id = '${L}'; update loja_integracoes set fonte_catalogo = true where id = '${IFB}'`);
}

grupo("A. três origens, um saldo local");
await exec(`insert into estoque_produtos (produto_id, loja_id, saldo, ativo) values ('${P_X}','${L}',10,true)`).catch(async () => { await exec(`insert into estoque_produtos (produto_id, loja_id, saldo) values ('${P_X}','${L}',10)`); });
await exec(`insert into produto_vinculos_externos (loja_id, integracao_id, item_externo_id, produto_id, origem) values
  ('${L}','${IFC}','bacon-combos','${P_X}','confirmado') on conflict do nothing`);
ok("upsert do importador JÁ PUBLICADO (integracao_id, item_externo_id) continua funcionando", (await erro(() => exec(`insert into produto_vinculos_externos (loja_id, integracao_id, item_externo_id, produto_id) values ('${L}','${IFB}','bacon-burgers','${P_X}') on conflict (integracao_id, item_externo_id) do update set produto_id = excluded.produto_id`))) === null);
ok("vínculo legado da A (Burgers) foi preservado", (await um(`select count(*)::int from produto_vinculos_externos where integracao_id='${IFB}' and item_externo_id='bacon-burgers' and tipo='item' and origem='importado'`)) === 1);
const reg = (conta, ord, cod, itens) => rpc("ifood_registrar_pedido", [L, ord, cod, 30, "C", null, "{}", JSON.stringify(itens), new Date().toISOString(), "em_preparo", conta]);
const item = (nome, qtd, item_id) => ({ nome, quantidade: qtd, preco_unitario: 30, item_id });
await reg(IFB, "o1", "1842", [item("X-Bacon", 1, "bacon-burgers")]);
await reg(IFC, "o2", "1842", [item("X-Bacon Combo", 2, "bacon-combos")]);
const f99 = await rpc("food99_registrar_pedido", [L, JSON.stringify({ origem_pedido_id: "n1", codigo: "1842", valor_total: 30, nome: "C", itens: [{ nome: "X-Bacon", quantidade: 3, preco_unitario: 30, produto_id: P_X }] }), "recebido", F99]);
if (f99.error) { console.log("ERRO 99Food:", f99.error); process.exit(1); }
await exec(`update pedidos set status = 'em_preparo' where id = '${f99.data}'`);
ok("saldo único debitado pelas três origens (1 + 2 + 3)", Number(await um(`select saldo from estoque_produtos where produto_id='${P_X}'`)) === 4, await um(`select saldo from estoque_produtos where produto_id='${P_X}'`));
ok("três vendas, três origens, mesmo código #1842 em contas diferentes", (await um(`select count(distinct integracao_id)::int from pedidos where origem_codigo='1842'`)) === 3);
ok("vínculo 'sugerido' NÃO baixa estoque", await (async () => {
  await exec(`insert into produto_vinculos_externos (loja_id, integracao_id, item_externo_id, produto_id, origem) values ('${L}','${IFC}','so-sugerido','${P_Y}','sugerido')`);
  return (await um(`select _item_externo_produto((select id from pedidos where origem_pedido_id='o2'), '${L}', 'so-sugerido')`)) === null;
})());

grupo("C. item sem vínculo: pendência, regularização e reenvio");
await exec(`insert into estoque_produtos (produto_id, loja_id, saldo) values ('${P_Y}','${L}',20)`);
await reg(IFC, "o3", "2001", [item("X-Bacon Combo", 1, "bacon-combos"), item("Batata G", 2, "batata-combos"), item("Batata M", 1, "batata-m-combos")]);
const p3 = await um(`select id from pedidos where origem_pedido_id = 'o3'`);
ok("pedido entra mesmo com itens sem vínculo", !!p3);
ok("o vinculado baixou (saldo 3) e os dois sem vínculo viraram pendência", Number(await um(`select saldo from estoque_produtos where produto_id='${P_X}'`)) === 3 && (await um(`select count(*)::int from estoque_sem_vinculo where pedido_id='${p3}' and resolvido_em is null`)) === 2);
const batataG = await um(`select id from pedido_itens where pedido_id='${p3}' and origem_item_id='batata-combos'`);
const batataM = await um(`select id from pedido_itens where pedido_id='${p3}' and origem_item_id='batata-m-combos'`);
const prev = (await rpc("estoque_regularizar_item", [L, batataG, P_Y, ADM1, false])).data;
ok("prévia mostra o impacto sem gravar", prev.saldo_antes === 20 && prev.saldo_depois === 18 && Number(await um(`select saldo from estoque_produtos where produto_id='${P_Y}'`)) === 20, prev);
ok("confirma: baixa 2", (await rpc("estoque_regularizar_item", [L, batataG, P_Y, ADM1, true])).data?.regularizado === true && Number(await um(`select saldo from estoque_produtos where produto_id='${P_Y}'`)) === 18);
ok("confirmar de novo não baixa outra vez", (await rpc("estoque_regularizar_item", [L, batataG, P_Y, ADM1, true])).data?.ja_regularizado === true && Number(await um(`select saldo from estoque_produtos where produto_id='${P_Y}'`)) === 18);
ok("segundo item do MESMO pedido no MESMO produto baixa à parte (não é engolido)", (await rpc("estoque_regularizar_item", [L, batataM, P_Y, ADM1, true])).data?.regularizado === true && Number(await um(`select saldo from estoque_produtos where produto_id='${P_Y}'`)) === 17);
await reg(IFC, "o3", "2001", [item("X-Bacon Combo", 1, "bacon-combos")]);
ok("reenvio do evento do pedido não baixa nada de novo", Number(await um(`select saldo from estoque_produtos where produto_id='${P_X}'`)) === 3 && Number(await um(`select saldo from estoque_produtos where produto_id='${P_Y}'`)) === 17);
ok("auditoria: quem, qual pedido, saldo antes/depois", (await q(`select usuario_id, saldo_antes, saldo_depois from estoque_regularizacoes where pedido_item_id='${batataG}'`))[0]?.saldo_depois === 18);
ok("produto de outra loja é recusado", (await rpc("estoque_regularizar_item", [L2, batataG, P_Y, ADM1, false])).error !== undefined);
ok("produto com ficha técnica: erro claro, nada grava", await (async () => {
  await exec(`insert into produto_ficha (produto_id, loja_id, ativa) values ('${P_FICHA}','${L}',true)`).catch(() => {});
  await reg(IFC, "o4", "2002", [item("Com ficha", 1, "ficha-combos")]);
  const it = await um(`select id from pedido_itens where pedido_id=(select id from pedidos where origem_pedido_id='o4')`);
  return (await rpc("estoque_regularizar_item", [L, it, P_FICHA, ADM1, true])).error?.includes("ficha_nao_suportada");
})());

grupo("D. última unidade entre contas");
await exec(`update estoque_produtos set saldo = 1 where produto_id='${P_X}'`);
await reg(IFB, "d1", "3001", [item("X-Bacon", 1, "bacon-burgers")]);
await reg(IFC, "d2", "3002", [item("X-Bacon Combo", 1, "bacon-combos")]);
ok("os dois pedidos externos já confirmados são preservados", (await um(`select count(*)::int from pedidos where origem_pedido_id in ('d1','d2')`)) === 2);
ok("saldo fica negativo (divergência visível ao operador), sem travar o pedido", Number(await um(`select saldo from estoque_produtos where produto_id='${P_X}'`)) === -1);

grupo("E. migrations pendentes A e C: ficha, estorno de regularizado, motivo da pausa");
const P = (n) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "migrations-aplicadas", n), "utf8");
{ const e = await erro(() => exec(P("2026-12-26_a_regularizacao_completa.sql"))); ok("migration A pendente aplica", e === null, e); }
{ const e = await erro(() => exec(P("2026-12-26_c_pausas_marketplace.sql"))); ok("migration C pendente aplica", e === null, e); }
{
  const ING = id(700);
  await exec(`insert into ingredientes (id, loja_id, nome, base, saldo) values ('${ING}','${L}','Carne','g',1000)`);
  await exec(`insert into ficha_linhas (produto_id, loja_id, ingrediente_id, quantidade) values ('${P_FICHA}','${L}','${ING}',240)`);
  await reg(IFC, "e1", "4001", [item("Com ficha", 2, "ficha-combos-2")]);
  const ped = await um(`select id from pedidos where origem_pedido_id='e1'`);
  const it = await um(`select id from pedido_itens where pedido_id='${ped}'`);
  const saldo = async () => Number(await um(`select saldo from ingredientes where id='${ING}'`));
  const pv = (await rpc("estoque_regularizar_item", [L, it, P_FICHA, ADM1, false])).data;
  ok("ficha: prévia mostra o ingrediente e não grava", pv?.ingredientes?.[0]?.saldo_depois === 520 && (await saldo()) === 1000, pv);
  await rpc("estoque_regularizar_item", [L, it, P_FICHA, ADM1, true]);
  await rpc("estoque_regularizar_item", [L, it, P_FICHA, ADM1, true]);
  ok("ficha: baixa 480 g uma vez só", (await saldo()) === 520, await saldo());
  await exec(`update pedidos set status='cancelado' where id='${ped}'`);
  await exec(`set test.uid = '${ADM1}'`);
  const r1 = await rpc("insumos_resolver_cancelamento", [ped, "retorno"]);
  await rpc("insumos_resolver_cancelamento", [ped, "retorno"]);
  ok("ficha: cancelar o regularizado devolve uma vez", !r1.error && (await saldo()) === 1000, [r1, await saldo()]);
  const pedG = await um(`select pedido_id from pedido_itens where id='${batataG}'`);
  const antes = Number(await um(`select saldo from estoque_produtos where produto_id='${P_Y}'`));
  await exec(`update pedidos set status='cancelado' where id='${pedG}'`);
  const r2 = await rpc("estoque_resolver_cancelamento", [pedG, P_Y, "retorno"]);
  ok("produto pronto: devolve a soma dos dois itens regularizados (3)", !r2.error && Number(await um(`select saldo from estoque_produtos where produto_id='${P_Y}'`)) === antes + 3, [r2, antes]);
  await exec(`set test.uid = ''`);
}

grupo("F. tamanhos e adicionais de fora (migration 2026-12-27)");
{ const e = await erro(() => exec(P("../migrations-pendentes/2026-12-27_tamanhos_adicionais_99food.sql").replace(/(alter table public\.extrato|do \$p\$\s*declare\s*v_def text := pg_get_functiondef\('public\.extrato)[\s\S]*$/, ""))); ok("parte de estoque da migration aplica sobre as funções vivas", e === null, e); }
{
  const [PV, T1, T2, GR, OP, CARNE, QUEIJO] = [800, 801, 802, 803, 804, 805, 806].map(id);
  await exec(`insert into produtos (id, loja_id, nome, preco) values ('${PV}','${L}','Variado',20);
    insert into produto_tamanhos (id, produto_id, nome, preco) values ('${T1}','${PV}','P',20), ('${T2}','${PV}','G',30);
    insert into produto_grupos (id, produto_id, nome) values ('${GR}','${PV}','Extras');
    insert into produto_opcoes (id, grupo_id, nome, preco) values ('${OP}','${GR}','Queijo',3);
    insert into ingredientes (id, loja_id, nome, base, saldo) values ('${CARNE}','${L}','Carne V','g',10000), ('${QUEIJO}','${L}','Queijo V','g',10000);
    insert into produto_ficha (produto_id, loja_id, ativa) values ('${PV}','${L}',true);
    insert into ficha_linhas (produto_id, loja_id, ingrediente_id, quantidade) values ('${PV}','${L}','${CARNE}',100);
    insert into ficha_linhas (produto_id, loja_id, ingrediente_id, quantidade, tamanho_id) values ('${PV}','${L}','${CARNE}',200,'${T2}');
    insert into ficha_linhas (produto_id, loja_id, ingrediente_id, quantidade, opcao_id) values ('${PV}','${L}','${QUEIJO}',30,'${OP}'), ('${PV}','${L}','${CARNE}',5,'${OP}');
    insert into produto_vinculos_externos (loja_id, integracao_id, item_externo_id, produto_id, origem) values ('${L}','${IFC}','var','${PV}','confirmado');
    insert into produto_vinculos_externos (loja_id, integracao_id, tipo, item_externo_id, produto_id, tamanho_id, origem) values ('${L}','${IFC}','tamanho','var>ext-g','${PV}','${T2}','confirmado');
    insert into produto_vinculos_externos (loja_id, integracao_id, tipo, item_externo_id, produto_id, opcao_id, origem) values ('${L}','${IFC}','opcao','var>ext-q','${PV}','${OP}','confirmado');`);
  const s = async (i) => Number(await um(`select saldo from ingredientes where id='${i}'`));
  const com = (ops) => ({ ...item("Variado", 2, "var"), opcoes: ops.map((o) => ({ id_externo: o, nome: o, quantidade: 1, preco: 0 })) });
  await reg(IFC, "v1", "5001", [com(["ext-g", "ext-q"])]);
  ok("tamanho G substitui a base e o adicional soma no mesmo ingrediente: carne 410, queijo 60", (await s(CARNE)) === 9590 && (await s(QUEIJO)) === 9940, [await s(CARNE), await s(QUEIJO)]);
  await reg(IFC, "v1", "5001", [com(["ext-g", "ext-q"])]);
  ok("reenvio não baixa de novo", (await s(CARNE)) === 9590);
  await reg(IFC, "v2", "5002", [com(["ext-g", "ext-desconhecido"])]);
  const it = await um(`select i.id from pedido_itens i join pedidos p on p.id=i.pedido_id where p.origem_pedido_id='v2'`);
  ok("adicional desconhecido: baixa o tamanho e deixa pendência", (await s(CARNE)) === 9190 && (await um(`select count(*)::int from estoque_sem_vinculo where pedido_item_id='${it}' and resolvido_em is null`)) === 1, await s(CARNE));
  ok("sem escolher os adicionais não regulariza", (await rpc("estoque_regularizar_item", [L, it, PV, ADM1, true])).error?.includes("escolha_adicionais"));
  const reg2 = await rpc("estoque_regularizar_item", [L, it, PV, ADM1, true, null, JSON.stringify([{ opcao_id: OP, quantidade: 1 }])]);
  ok("regularizar baixa só a diferença (adicional): carne 10, queijo 60", !reg2.error && (await s(CARNE)) === 9180 && (await s(QUEIJO)) === 9880, [reg2, await s(CARNE), await s(QUEIJO)]);
  await reg(IFC, "v3", "5003", [com([])]);
  const it3 = await um(`select i.id from pedido_itens i join pedidos p on p.id=i.pedido_id where p.origem_pedido_id='v3'`);
  ok("sem tamanho identificado: não baixa nada e pede o tamanho", (await s(CARNE)) === 9180 && (await rpc("estoque_regularizar_item", [L, it3, PV, ADM1, true])).error?.includes("escolha_tamanho"));
  const reg3 = await rpc("estoque_regularizar_item", [L, it3, PV, ADM1, true, T1, "[]"]);
  ok("regularizar escolhendo o tamanho P: 200 g", !reg3.error && (await s(CARNE)) === 8980, [reg3, await s(CARNE)]);
}

{ const rb = P("../migrations-pendentes/_rollback_2026-12-27_tamanhos_adicionais_99food.sql").split("alter table public.extrato_lotes")[0].replace(/do \$g\$ begin[\s\S]*?end \$g\$;/, "");
  const e = await erro(() => exec(rb)); ok("rollback da 2026-12-27 (estoque) restaura as funções", e === null && (await um(`select count(*)::int from pg_proc where proname='_composicao_ficha'`)) === 0, e); }

grupo("rollback da C");
{ const e = await erro(() => exec(M("_rollback_2026-12-25_fonte_catalogo_vinculos.sql"))); ok("rollback recusa quando há regularização gravada", e !== null && e.includes("regulariza"), e); }

console.log(`\n${passou} passaram, ${falhas.length} falharam`);
if (falhas.length) { console.log(falhas.map((f) => " - " + f).join("\n")); process.exit(1); }
process.exit(0);
