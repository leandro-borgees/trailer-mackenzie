// Ingredientes e ficha técnica (migrations 2026-12-22) num Postgres 17 descartável. Mesmas variáveis e fixture de ../estoque (ver o README de lá).
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const { PG_BIN, PG_DEPS } = process.env;
if (!PG_BIN || !PG_DEPS) {
  console.error("Defina PG_BIN (pasta com postgres/initdb/pg_ctl) e PG_DEPS (pasta onde o pacote npm `pg` está instalado).");
  process.exit(2);
}
const pg = createRequire(join(PG_DEPS, "package.json"))("pg");
const aqui = dirname(fileURLToPath(import.meta.url));
const dir = join(aqui, "..", "estoque", "fixture");
const repo = join(aqui, "..", "..", "..");
const ler = (p) => readFileSync(p, "utf8");

const porta = 54998;
const dados = mkdtempSync(join(tmpdir(), "insumos-pg-"));
execFileSync(join(PG_BIN, "initdb"), ["-D", dados, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C"], { stdio: "ignore" });
execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dados, "-w", "-l", join(dados, "log.txt"), "-o", `-p ${porta} -c max_connections=60 -c deadlock_timeout=50ms -c fsync=off`, "start"], { stdio: "ignore" });
process.on("exit", () => {
  try { execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dados, "-m", "immediate", "stop"], { stdio: "ignore" }); } catch {}
  try { rmSync(dados, { recursive: true, force: true }); } catch {}
});
const conectar = async () => {
  const c = new pg.Client({ host: "127.0.0.1", port: porta, user: "postgres", database: "postgres" });
  await c.connect();
  await c.query("set statement_timeout = '15s'");
  return c;
};
const principal = await conectar();
const db = {
  query: (sql, p = []) => principal.query(sql, p),
  exec: async (sql) => {
    try { await principal.query(sql); } catch (e) { await principal.query("rollback").catch(() => {}); throw e; }
  },
};
const q = async (sql, p = []) => (await db.query(sql, p)).rows;
const um = async (sql, p = []) => Object.values((await q(sql, p))[0] ?? { x: undefined })[0];

await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  set check_function_bodies = off;
`);
await db.exec(ler(dir + "/tabelas.sql"));
await db.exec(ler(dir + "/funcoes.sql"));
await db.exec(ler(repo + "/supabase/migrations-aplicadas/_backup_ifood_registrar_pedido_antes_estoque.sql"));


const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [L, L2, ADM1, ADM2, C1, PRATO, COMBO] = [1, 2, 3, 4, 5, 10, 11].map(id);
await db.exec(`
  insert into lojas (id, slug, nome) values ('${L}','loja-a','A'), ('${L2}','loja-b','B');
  insert into loja_config (loja_id, aberto, abertura_automatica) values ('${L}', true, false), ('${L2}', true, false);
  insert into perfis (id, nome, sobrenome, celular) values ('${ADM1}','Adm','Um','1'),('${ADM2}','Adm','Dois','2'),('${C1}','Cli','Um','3');
  insert into loja_admins values ('${L}','${ADM1}'), ('${L2}','${ADM2}');
  insert into produtos (id, loja_id, nome, preco) values ('${PRATO}','${L}','X-Bacon',30), ('${COMBO}','${L}','Combo Bacon',50);
`);

let passou = 0;
const falhas = [];
const grupo = (t) => console.log(`\n== ${t}`);
const ok = (nome, cond, obtido = "") => {
  if (cond) { passou++; console.log("  passou  " + nome); }
  else { falhas.push(nome); console.log("  FALHOU  " + nome + "  -> " + JSON.stringify(obtido)); }
};
const erro = async (f) => { try { await f(); return null; } catch (e) { return e.message; } };

const M = (n) => ler(repo + "/supabase/migrations-aplicadas/" + n);
const core = () => um(`select md5(pg_get_functiondef('_criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)'::regprocedure))`);
const defCore = () => um(`select pg_get_functiondef('_criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)'::regprocedure)`);

grupo("1. migrações na ordem de produção");
// ordem real do supabase_migrations (2026-12-17_99food.sql fica de fora: precisa das tabelas de integração, que a réplica não tem; o gatilho 99Food só depende de pedido_itens e das tabelas de estoque)
const ordem = ["2026-12-17_estoque.sql", "2026-12-17_estoque_99food.sql", "2026-12-18_estoque_contagem.sql", "2026-12-19_expedicao.sql", "2026-12-20_promocoes_margem.sql", "2026-12-21_frete_margem.sql"];
for (const m of ordem) {
  const e = await erro(() => db.exec(M(m)));
  ok(`${m} aplica sobre a réplica`, e === null, e);
  if (e) process.exit(1);
}
await db.exec("set check_function_bodies = on;");
const antesMd5 = await core();
const antesDef = await defCore();
for (const m of ["2026-12-22_ingredientes.sql", "2026-12-22_ingredientes_checkout.sql"]) {
  const e = await erro(() => db.exec(M(m)));
  ok(`${m} aplica sobre a réplica`, e === null, e);
  if (e) process.exit(1);
}
const depoisMd5 = await core();
console.log("  md5 _criar_pedido_core antes da Fase 8: " + antesMd5 + " | depois: " + depoisMd5);
ok("a Fase 8 altera _criar_pedido_core", antesMd5 !== depoisMd5);
if (process.env.DEFINICAO_PRODUCAO_MD5) ok("definição depois da Fase 8 = definição em produção (md5)", depoisMd5 === process.env.DEFINICAO_PRODUCAO_MD5, depoisMd5);
const dep = await defCore();
const lin = (s) => new Set(s.replace(/\r/g, "").split("\n"));
const [a, b] = [lin(antesDef), lin(dep)];
const removidas = [...a].filter((x) => !b.has(x)), novas = [...b].filter((x) => !a.has(x));
console.log(`  diferença: ${removidas.length} linhas saem, ${novas.length} entram`);
for (const x of removidas) console.log("   -" + x.trim());
for (const x of novas) console.log("   +" + x.trim());

const rpc = async (quem, fn, args = {}, cli = principal) => {
  const ks = Object.keys(args);
  const vals = ks.map((k) => (args[k] !== null && typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k]));
  try {
    await cli.query(`set test.uid = '${quem.uid ?? ""}'; set role ${quem.role ?? "authenticated"};`);
    const r = await cli.query(`select ${fn}(${ks.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`, vals);
    return { data: r.rows[0].r, error: null };
  } catch (e) {
    return { data: null, error: { message: e.message } };
  } finally {
    await cli.query(`reset role; set test.uid = '';`).catch(() => {});
  }
};
const must = (r, o) => { if (r.error) throw new Error(o + ": " + r.error.message); return r.data; };
const A = { uid: ADM1 }, B = { uid: ADM2 }, C = { uid: C1 }, SV = { role: "service_role" }, ANON = { role: "anon" };
const sel = async (quem, sql, p = []) => {
  try {
    await db.exec(`set test.uid = '${quem.uid ?? ""}'; set role ${quem.role ?? "authenticated"};`);
    return { data: await q(sql, p), error: null };
  } catch (e) { return { data: [], error: { message: e.message } }; } finally { await db.exec(`reset role; set test.uid = '';`).catch(() => {}); }
};

const it = (p, qtd, extra = {}) => ({ produto_id: p, quantidade: qtd, ...extra });
const pedir = (itens, cli = principal) => rpc(C, "criar_pedido", { p_loja_id: L, p_itens: itens, p_gateway: "mercado_pago", p_metodo: "pix" }, cli);
let cheddar;
const saldo = async () => Number(await um(`select saldo from ingredientes where id = $1`, [cheddar]));
const contar = async (v) => must(await rpc(A, "ingrediente_movimentar", { p_id: cheddar, p_tipo: "ajuste", p_quantidade: v, p_unidade: "g", p_embalagens: null, p_motivo: "teste", p_chave: randomUUID(), p_saldo_visto: await saldo() }), "contar");
const soltar = (pid) => rpc(SV, "estoque_liberar_reserva", { p_pedido_id: pid });
const confirmar = (pid, cli = principal) => rpc(SV, "confirmar_pagamento_pedido", { p_id: pid, p_referencia: "ref-f8" }, cli);
const fora = async () => must(await rpc(ANON, "insumos_indisponiveis", { p_loja_id: L }), "indisp");
const ficha = (p, linhas) => rpc(A, "ficha_salvar", { p_produto_id: p, p_linhas: linhas });
const ln = (qtd, extra = {}) => ({ ingrediente_id: cheddar, quantidade: qtd, unidade: "g", ...extra });
const abertos = [];
const conectarNovo = async () => { const c2 = await conectar(); abertos.push(c2); return c2; };

grupo("2. compatibilidade do checkout: produto SEM ficha e sem controle");
let r = await pedir([it(PRATO, 2)]);
ok("pedido simples continua sendo criado", !r.error && !!r.data, r.error?.message);
const simples = r.data;
const linhaSimples = (await q(`select preco_no_momento, quantidade, opcoes, tamanho_id from pedido_itens where pedido_id = $1`, [simples]))[0];
ok("preço, quantidade e total iguais ao de antes (2 x 30)", Number(linhaSimples.preco_no_momento) === 30 && linhaSimples.quantidade === 2 && Number(await um(`select valor_total from pedidos where id = $1`, [simples])) === 60, linhaSimples);
ok("sem ficha não cria composição de insumos", Number(await um(`select count(*) from pedido_item_insumos`)) === 0);
must(await confirmar(simples), "confirma simples");
ok("pagamento confirma e o pedido entra em preparo", (await um(`select status from pedidos where id = $1`, [simples])) === "em_preparo");
ok("transação criada uma vez", Number(await um(`select count(*) from transacoes where pedido_id = $1`, [simples])) === 1);
must(await confirmar(simples), "reenvio simples");
ok("webhook repetido não duplica a transação", Number(await um(`select count(*) from transacoes where pedido_id = $1`, [simples])) === 1);

grupo("3. cadastro e unidades");
cheddar = must(await rpc(A, "ingrediente_salvar", { p_loja_id: L, p_id: null, p_nome: "Cheddar", p_unidade: "kg", p_contagem: 0, p_minimo: 0.3, p_custo: 30 }), "ingrediente");
const i = (await q(`select * from ingredientes where id = $1`, [cheddar]))[0];
ok("kg vira g, mínimo 300 g, R$ 30/kg = 0,03/g", i.base === "g" && Number(i.minimo) === 300 && Number(i.custo) === 0.03, i);
const chave = randomUUID();
const ent = { p_id: cheddar, p_tipo: "entrada", p_quantidade: 1, p_unidade: "kg", p_embalagens: null, p_motivo: "", p_chave: chave };
ok("entrada de 1 kg = 1000 g", Number(must(await rpc(A, "ingrediente_movimentar", ent), "entrada")) === 1000);
ok("mesma chave não duplica", Number(must(await rpc(A, "ingrediente_movimentar", ent), "entrada2")) === 1000);
ok("2 embalagens de 500 g = 1000 g", Number(must(await rpc(A, "ingrediente_movimentar", { ...ent, p_quantidade: 500, p_unidade: "g", p_embalagens: 2, p_chave: randomUUID() }), "emb")) === 2000);
ok("unidade incompatível é recusada", /compatível/.test((await rpc(A, "ingrediente_movimentar", { ...ent, p_unidade: "L", p_chave: randomUUID() })).error?.message ?? ""));
ok("conferência com saldo velho é recusada", /mudou/.test((await rpc(A, "ingrediente_movimentar", { ...ent, p_tipo: "ajuste", p_chave: randomUUID(), p_saldo_visto: 1 })).error?.message ?? ""));
ok("nome repetido é recusado", /Já existe/.test((await rpc(A, "ingrediente_salvar", { p_loja_id: L, p_id: null, p_nome: "cheddar", p_unidade: "g", p_contagem: 0, p_minimo: null, p_custo: null })).error?.message ?? ""));

grupo("4. ficha e modo");
ok("não liga ficha sem linhas", /pelo menos um ingrediente/.test((await rpc(A, "produto_controle_definir", { p_produto_id: PRATO, p_modo: "ficha" })).error?.message ?? ""));
ok("ficha 30 g", !(await ficha(PRATO, [ln(30)])).error);
ok("ficha do combo: 0,06 kg", !(await ficha(COMBO, [ln(0.06, { unidade: "kg" })])).error);
ok("0,06 kg gravado como 60 g", Number(await um(`select quantidade from ficha_linhas where produto_id = $1`, [COMBO])) === 60);
ok("ingrediente repetido na ficha é recusado", /duas vezes/.test((await ficha(PRATO, [ln(30), ln(10)])).error?.message ?? ""));
ok("recusa não apagou a ficha anterior", Number(await um(`select count(*) from ficha_linhas where produto_id = $1`, [PRATO])) === 1);
await contar(240);
r = await pedir([it(PRATO, 1)]);
ok("ficha salva mas desligada não reserva", !r.error && Number(await um(`select count(*) from pedido_item_insumos where pedido_id = $1`, [r.data])) === 0, r.error?.message);
must(await soltar(r.data), "soltar");
must(await rpc(A, "produto_controle_definir", { p_produto_id: PRATO, p_modo: "ficha" }), "liga prato");
must(await rpc(A, "produto_controle_definir", { p_produto_id: COMBO, p_modo: "ficha" }), "liga combo");

grupo("5. carrinho e reserva");
r = await pedir([it(PRATO, 4), it(COMBO, 3)]);
ok("240 g: 4 pratos + 3 combos (300 g) é recusado", /Não há unidades suficientes/.test(r.error?.message ?? ""), r.error?.message ?? "passou");
ok("o carrinho recusado não deixou reserva", Number(await um(`select count(*) from pedido_item_insumos where loja_id = $1`, [L])) === 0);
r = await pedir([it(PRATO, 4), it(COMBO, 2)]);
ok("4 pratos + 2 combos (240 g) cabe", !r.error, r.error?.message);
const cheio = r.data;
ok("com tudo reservado, outro pedido não passa", !!(await pedir([it(PRATO, 1)])).error);
ok("cardápio anônimo vê os dois fora", (await fora()).produtos.slice().sort().join() === [PRATO, COMBO].sort().join());
ok("troca de modo recusada com checkout em aberto", /aguardando pagamento/.test((await rpc(A, "produto_controle_definir", { p_produto_id: PRATO, p_modo: "sem" })).error?.message ?? ""));
must(await soltar(cheio), "soltar");
ok("cobrança recusada solta a reserva", (await fora()).produtos.length === 0);

grupo("6. concorrência (conexões independentes)");
const c2 = await conectarNovo();
for (let v = 1; v <= 5; v++) {
  const rs = await Promise.all([pedir([it(PRATO, 5)], principal), pedir([it(PRATO, 5)], c2)]);
  const bons = rs.filter((x) => !x.error);
  ok(`rodada ${v}: dois checkouts de 150 g contra 240 g, só um passa`, bons.length === 1, rs.map((x) => x.error?.message ?? "ok").join(" | "));
  for (const b of bons) must(await soltar(b.data), "soltar");
}
{
  const rs = await Promise.all([pedir([it(PRATO, 3), it(COMBO, 1)], principal), pedir([it(COMBO, 1), it(PRATO, 3)], c2)]);
  ok("carrinhos em ordem inversa: sem deadlock, só um passa", rs.filter((x) => !x.error).length === 1 && !rs.some((x) => /deadlock/i.test(x.error?.message ?? "")), rs.map((x) => x.error?.message ?? "ok").join(" | "));
  for (const b of rs.filter((x) => !x.error)) must(await soltar(b.data), "soltar");
}

grupo("7. baixa e reenvio");
const venda = must(await pedir([it(COMBO, 2)]), "2 combos");
ok("antes do pagamento o saldo físico não muda", (await saldo()) === 240);
const cs = await Promise.all([confirmar(venda, principal), confirmar(venda, c2), confirmar(venda, await conectarNovo())]);
ok("três confirmações simultâneas sem erro", cs.every((x) => !x.error), cs.map((x) => x.error?.message).join("|"));
ok("2 combos vendidos: 240 g -> 120 g", (await saldo()) === 120);
ok("uma única movimentação de venda", Number(await um(`select count(*) from ingrediente_movimentos where pedido_id = $1 and tipo = 'venda'`, [venda])) === 1);
must(await confirmar(venda), "reenvio");
ok("reenvio depois não baixa de novo", (await saldo()) === 120);
ok("transação do pedido com ficha criada uma vez", Number(await um(`select count(*) from transacoes where pedido_id = $1`, [venda])) === 1);
ok("com 120 g o prato cabe 4 vezes", !(r = await pedir([it(PRATO, 4)])).error, r.error?.message);
must(await soltar(r.data), "soltar");
ok("e não 5", !!(await pedir([it(PRATO, 5)])).error);

grupo("8. histórico e cancelamento");
must(await ficha(COMBO, [ln(999)]), "edita ficha");
must(await rpc(A, "atualizar_status_pedido", { p_id: venda, p_novo_status: "cancelado" }), "cancelar");
ok("cancelar não devolve sozinho", (await saldo()) === 120);
ok("outra loja não resolve o cancelamento", !!(await rpc(B, "insumos_resolver_cancelamento", { p_pedido_id: venda, p_destino: "retorno" })).error);
must(await rpc(A, "insumos_resolver_cancelamento", { p_pedido_id: venda, p_destino: "retorno" }), "retorno");
ok("retorno usa a composição original (120 g), não a ficha editada", (await saldo()) === 240);
must(await rpc(A, "insumos_resolver_cancelamento", { p_pedido_id: venda, p_destino: "retorno" }), "retorno2");
ok("retorno repetido não soma de novo", (await saldo()) === 240);
must(await ficha(COMBO, [ln(60)]), "volta ficha");
const v2 = must(await pedir([it(COMBO, 1)]), "combo 2");
must(await confirmar(v2), "conf");
must(await rpc(A, "atualizar_status_pedido", { p_id: v2, p_novo_status: "cancelado" }), "cancelar 2");
must(await rpc(A, "insumos_resolver_cancelamento", { p_pedido_id: v2, p_destino: "perda" }), "perda");
ok("perda depois do preparo não devolve ao saldo", (await saldo()) === 180);

grupo("9. pagamento tardio");
const tarde = must(await pedir([it(PRATO, 6)]), "tarde");
must(await soltar(tarde), "expira");
await contar(100);
must(await confirmar(tarde), "conf tardia");
let p = (await q(`select status, estoque_pendente_em from pedidos where id = $1`, [tarde]))[0];
ok("pago sem ingrediente fica esperando o lojista", p.status === "aguardando_pagamento" && !!p.estoque_pendente_em, p);
ok("e não baixou", (await saldo()) === 100);
ok("ainda não virou transação (fora do financeiro)", Number(await um(`select count(*) from transacoes where pedido_id = $1`, [tarde])) === 0);
ok("liberar sem repor é recusado", !!(await rpc(A, "estoque_liberar_pedido_pago", { p_pedido_id: tarde })).error);
await contar(180);
must(await rpc(A, "estoque_liberar_pedido_pago", { p_pedido_id: tarde }), "liberar");
ok("depois de repor, libera e baixa uma vez", (await saldo()) === 0);
ok("só então entra em transacoes", Number(await um(`select count(*) from transacoes where pedido_id = $1`, [tarde])) === 1);

grupo("10. tamanho e adicional");
await contar(240);
await q(`insert into produto_tamanhos (id, produto_id, nome, preco, ordem) values ('${id(21)}','${PRATO}','P',25,0), ('${id(22)}','${PRATO}','G',40,1)`);
const [TP, TG] = [id(21), id(22)];
await q(`insert into produto_grupos (id, produto_id, nome, minimo, maximo) values ('${id(23)}','${PRATO}','Extras',0,3)`);
await q(`insert into produto_opcoes (id, grupo_id, nome, preco) values ('${id(24)}','${id(23)}','Cheddar extra',5)`);
const EX = id(24);
must(await ficha(PRATO, [ln(30), ln(90, { tamanho_id: TG }), ln(50, { opcao_id: EX })]), "ficha completa");
r = await pedir([it(PRATO, 1, { tamanho_id: TG, opcoes: [{ opcao_id: EX, quantidade: 2 }] })]);
let s = r.error ? [] : await q(`select quantidade from pedido_item_insumos where pedido_id = $1`, [r.data]);
ok("G (90 g, substitui a base) + 2 adicionais (100 g) = 190 g", s.length === 1 && Number(s[0].quantidade) === 190, r.error?.message ?? s);
if (!r.error) {
  const o = (await q(`select opcoes, tamanho_id from pedido_itens where pedido_id = $1`, [r.data]))[0];
  ok("pedido guarda o tamanho e o id do adicional", o.tamanho_id === TG && o.opcoes[0].opcao_id === EX, o);
  must(await soltar(r.data), "soltar");
}
r = await pedir([it(PRATO, 1, { tamanho_id: TP })]);
s = r.error ? [] : await q(`select quantidade from pedido_item_insumos where pedido_id = $1`, [r.data]);
ok("P sem linhas próprias usa a base: 30 g", s.length === 1 && Number(s[0].quantidade) === 30, r.error?.message);
if (!r.error) must(await soltar(r.data), "soltar");
await contar(40);
const f = await fora();
ok("40 g: tamanho G fora, P à venda", f.tamanhos.includes(TG) && !f.tamanhos.includes(TP) && !f.produtos.includes(PRATO), f);
ok("40 g: só o adicional (50 g) fica fora", f.opcoes.includes(EX));
ok("sem o adicional o produto vende", !(r = await pedir([it(PRATO, 1, { tamanho_id: TP })])).error, r.error?.message);
if (!r.error) must(await soltar(r.data), "soltar");
ok("com o adicional não vende", !!(await pedir([it(PRATO, 1, { tamanho_id: TP, opcoes: [{ opcao_id: EX, quantidade: 1 }] })])).error);

grupo("11. pausa manual");
await q(`update produtos set disponivel_hoje = false where id = $1`, [COMBO]);
await contar(1000);
ok("reposição devolve disponibilidade por saldo", (await fora()).produtos.length === 0);
ok("e a pausa do lojista continua", (await um(`select disponivel_hoje from produtos where id = $1`, [COMBO])) === false);
ok("produto pausado não vende mesmo com saldo", !!(await pedir([it(COMBO, 1)])).error);

grupo("12. produto pronto (estoque simples da Fase 2)");
await q(`update produtos set disponivel_hoje = true where id = $1`, [COMBO]);
must(await rpc(A, "produto_controle_definir", { p_produto_id: COMBO, p_modo: "pronto", p_contagem: 3 }), "pronto");
ok("aba antiga de estoque não liga unidades por cima de ficha ativa", /ficha técnica/.test((await rpc(A, "estoque_ativar", { p_produto_id: PRATO, p_contagem: 5 })).error?.message ?? ""));
const antes = await saldo();
const pr = must(await pedir([it(COMBO, 2)]), "pronto");
must(await confirmar(pr), "conf pronto");
ok("venda de unidade pronta baixa a unidade (Fase 2)", Number(await um(`select saldo from estoque_produtos where produto_id = $1`, [COMBO])) === 1);
ok("e não desconta ingrediente, mesmo com ficha salva", (await saldo()) === antes);
ok("sem unidade, a Fase 2 continua recusando", !!(await pedir([it(COMBO, 2)])).error);

grupo("13. marketplace");
await q(`update produtos set ifood_item_id = 'zz-if-1' where id = $1`, [COMBO]);
must(await rpc(A, "produto_controle_definir", { p_produto_id: COMBO, p_modo: "ficha" }), "ficha combo");
const base = await saldo();
const args = { p_loja_id: L, p_origem_pedido_id: "zz-ped-1", p_codigo: "1", p_valor_total: 100, p_nome: "Teste", p_celular: null, p_dados: {}, p_itens: [{ nome: "Combo", quantidade: 2, item_id: "zz-if-1" }, { nome: "Item estranho", quantidade: 1, item_id: "nada" }] };
const ex = must(await rpc(SV, "ifood_registrar_pedido", args), "ifood");
ok("iFood com vínculo baixa pela ficha base: -120 g", (await saldo()) === base - 120);
must(await rpc(SV, "ifood_registrar_pedido", args), "ifood reenvio");
ok("reenvio do evento iFood não baixa de novo", (await saldo()) === base - 120);
let sem = await q(`select nome from estoque_sem_vinculo where pedido_id = $1`, [ex]);
ok("item sem vínculo fica para o lojista conferir", sem.length === 1 && sem[0].nome === "Item estranho", sem);
await contar(50);
const ex2 = must(await rpc(SV, "ifood_registrar_pedido", { ...args, p_origem_pedido_id: "zz-ped-2", p_itens: [args.p_itens[0]] }), "ifood 2");
ok("venda externa acima do saldo é preservada e deixa divergência (-70 g)", !!ex2 && (await saldo()) === -70);
await q(`update produtos set ifood_item_id = 'zz-if-2' where id = $1`, [PRATO]);
const ex3 = must(await rpc(SV, "ifood_registrar_pedido", { ...args, p_origem_pedido_id: "zz-ped-3", p_itens: [{ nome: "X-Bacon", quantidade: 1, item_id: "zz-if-2" }] }), "ifood 3");
ok("iFood de produto com ficha por tamanho não baixa no chute", (await saldo()) === -70);
sem = await q(`select nome from estoque_sem_vinculo where pedido_id = $1`, [ex3]);
ok("e vira pendência visível", sem.length === 1 && /conferir ingredientes/.test(sem[0].nome), sem);

grupo("14. autorização entre lojas");
for (const t of ["ingredientes", "ingrediente_movimentos", "ficha_linhas", "produto_ficha", "pedido_item_insumos"]) {
  for (const [nome, quem] of [["outra loja", B], ["cliente", C]]) {
    const x = await sel(quem, `select * from ${t} where loja_id = $1`, [L]);
    ok(`${nome} não lê ${t}`, !!x.error || x.data.length === 0);
  }
}
ok("outra loja não movimenta", !!(await rpc(B, "ingrediente_movimentar", { ...ent, p_chave: randomUUID() })).error);
ok("outra loja não salva ficha", !!(await rpc(B, "ficha_salvar", { p_produto_id: PRATO, p_linhas: [] })).error);
ok("outra loja não troca o modo", !!(await rpc(B, "produto_controle_definir", { p_produto_id: PRATO, p_modo: "sem" })).error);
ok("cliente não cadastra ingrediente", !!(await rpc(C, "ingrediente_salvar", { p_loja_id: L, p_id: null, p_nome: "x", p_unidade: "g", p_contagem: 0, p_minimo: null, p_custo: null })).error);
const alheio = must(await rpc(B, "ingrediente_salvar", { p_loja_id: L2, p_id: null, p_nome: "Alheio", p_unidade: "g", p_contagem: 1, p_minimo: null, p_custo: null }), "alheio");
ok("ficha não aceita ingrediente de outra loja", /não existe nesta loja/.test((await ficha(PRATO, [{ ingrediente_id: alheio, quantidade: 1, unidade: "g" }])).error?.message ?? ""));
ok("insert direto na tabela é negado ao admin", !!(await sel(A, `insert into ingredientes (loja_id, nome, base) values ($1,'direto','g')`, [L])).error);

grupo("15. remover ingrediente de produto removido (pendente 2027-01-04)");
const P = (n) => ler(repo + "/supabase/migrations-pendentes/" + n);
const preso = must(await rpc(A, "ingrediente_salvar", { p_loja_id: L, p_id: null, p_nome: "Preso", p_unidade: "g", p_contagem: 10, p_minimo: null, p_custo: null }), "preso");
const [VIVO, MORTO] = [randomUUID(), randomUUID()];
await q(`insert into produtos (id, loja_id, nome, preco) values ($1,$3,'Vivo',1), ($2,$3,'Morto',1)`, [VIVO, MORTO, L]);
for (const prod of [VIVO, MORTO]) must(await ficha(prod, [{ ingrediente_id: preso, quantidade: 1, unidade: "g" }]), "ficha preso");
await q(`update produtos set ativo = false, rascunho = false where id = $1`, [MORTO]);
const remover = (quem) => rpc(quem, "ingrediente_remover", { p_id: preso });
const linhasPreso = () => um(`select count(*)::int from ficha_linhas where ingrediente_id = $1`, [preso]);
const mig = await erro(() => db.exec(P("2027-01-04_ingrediente_remover_produto_removido.sql")));
ok("migration aplica", mig === null, mig);
ok("outra loja não remove", !!(await remover(B)).error);
ok("produto ativo continua bloqueando, sem apagar nada", /ficha técnica/.test((await remover(A)).error?.message ?? "") && (await linhasPreso()) === 2);
await q(`update produtos set ativo = false, rascunho = true where id = $1`, [VIVO]);
ok("rascunho também bloqueia", /ficha técnica/.test((await remover(A)).error?.message ?? ""));
await q(`update produtos set rascunho = false where id = $1`, [VIVO]);
const volta = await erro(() => db.exec(P("_rollback_2027-01-04_ingrediente_remover_produto_removido.sql")));
ok("rollback volta a bloquear", volta === null && /ficha técnica/.test((await remover(A)).error?.message ?? ""), volta);
await db.exec(P("2027-01-04_ingrediente_remover_produto_removido.sql"));
const rem = await remover(A);
ok("só produtos removidos: remove e limpa as linhas", !rem.error && (await linhasPreso()) === 0 && (await um(`select ativo from ingredientes where id = $1`, [preso])) === false, rem.error);

grupo("16. rollback da Fase 8");
const rb = await erro(() => db.exec(M("_rollback_2026-12-22_ingredientes.sql")));
ok("rollback executa sem erro", rb === null, rb);

console.log(`\n${passou} passaram, ${falhas.length} falharam`);
if (falhas.length) console.log(falhas.map((x) => " - " + x).join("\n"));
for (const c of abertos) await c.end().catch(() => {});
await principal.end();
process.exitCode = falhas.length ? 1 : 0;
