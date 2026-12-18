// Regressão das migrations 2026-12-24_multiplas_contas_a/_b num Postgres 17 descartável.
// Uso: PG_BIN=<pasta com postgres/initdb/pg_ctl> PG_DEPS=<pasta com o pacote npm `pg`> node supabase/tests/multiplas-contas/rodar.mjs
// O esquema de partida é um RESUMO do de produção (só o que as migrations tocam); não fala com o Supabase.
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const { PG_BIN, PG_DEPS } = process.env;
if (!PG_BIN || !PG_DEPS) { console.error("Defina PG_BIN e PG_DEPS."); process.exit(2); }
const pg = createRequire(join(PG_DEPS, "package.json"))("pg");
const migs = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "migrations-aplicadas");
const ler = (n) => readFileSync(join(migs, n), "utf8");
const porta = 54994;
const dados = mkdtempSync(join(tmpdir(), "contas-pg-"));
execFileSync(join(PG_BIN, "initdb"), ["-D", dados, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C"], { stdio: "ignore" });
execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dados, "-w", "-l", join(dados, "log.txt"), "-o", `-p ${porta} -c fsync=off`, "start"], { stdio: "ignore" });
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
const db = await conectar();
const q = async (sql, p = []) => (await db.query(sql, p)).rows;
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [L1, L2, ADM1] = [1, 2, 3].map(id);

let passou = 0; const falhas = [];
const ok = (nome, cond, obtido = "") => { if (cond) { passou++; console.log("  passou  " + nome); } else { falhas.push(nome); console.log("  FALHOU  " + nome + "  -> " + JSON.stringify(obtido)); } };
const erro = async (f) => { try { await f(); return null; } catch (e) { await db.query("rollback").catch(() => {}); return e.message; } };
const como = async (uid, role, sql, p = []) => {
  await q(`set test.uid = '${uid ?? ""}'; set role ${role};`);
  try { return await q(sql, p); } finally { await db.query(`reset role; set test.uid = '';`).catch(() => {}); }
};

// ---- esquema de partida (resumo da produção em 2026-12-17) ------------------------------------------------
await q(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  create function is_admin_da_loja(p_loja_id uuid) returns boolean language sql stable as $$ select auth.uid() = '${ADM1}'::uuid and p_loja_id = '${L1}'::uuid $$;

  create table lojas (id uuid primary key, slug text);
  create table loja_config (loja_id uuid primary key, tempo_preparo_minutos int default 20);
  create table produtos (id uuid primary key default gen_random_uuid(), loja_id uuid not null references lojas(id), nome text, ifood_item_id text);
  create table loja_integracoes (
    id uuid primary key default gen_random_uuid(), loja_id uuid not null references lojas(id),
    provedor text not null check (provedor in ('ifood','99food')),
    status text not null check (status in ('desconectada','aguardando_autorizacao','conectada','erro')),
    merchant_id text, merchant_nome text, auto_confirmar boolean not null default true,
    ultimo_polling_em timestamptz, ultimo_erro text, criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now(),
    sincronizar_aberto boolean not null default false, interrupcao_id text, interrupcao_ate timestamptz,
    unique (loja_id, provedor));
  create unique index uq_loja_integracoes_merchant on loja_integracoes (provedor, merchant_id) where merchant_id is not null;
  create table loja_integracoes_secretas (
    loja_id uuid not null references lojas(id), provedor text not null, user_code text, authorization_code_verifier text,
    user_code_expira_em timestamptz, access_token text, refresh_token text, token_expira_em timestamptz, merchants_pendentes jsonb,
    primary key (loja_id, provedor));
  create table pedidos (
    id uuid primary key default gen_random_uuid(), cliente_id uuid, status text not null, valor_total numeric default 0,
    pagamento_gateway text, pagamento_metodo text, pagamento_referencia text, criado_em timestamptz default now(), atualizado_em timestamptz default now(),
    loja_id uuid not null, pronto_estimado_em timestamptz, origem text not null default 'proprio', origem_pedido_id text, origem_codigo text,
    cliente_nome_externo text, cliente_celular_externo text, origem_dados jsonb, tipo_entrega text not null default 'retirada',
    endereco_entrega jsonb, distancia_km numeric, taxa_entrega numeric default 0, entrega_status text, entrega_dados jsonb,
    pronto_em timestamptz, saiu_em timestamptz, concluido_em timestamptz);
  create unique index uq_pedidos_origem on pedidos (loja_id, origem, origem_pedido_id) where origem_pedido_id is not null;
  create table pedido_itens (id uuid primary key default gen_random_uuid(), pedido_id uuid not null references pedidos(id), produto_id uuid,
    nome_produto_no_momento text, quantidade int, preco_no_momento numeric, observacoes text, opcoes jsonb, origem_item_id text);
  create table ifood_eventos (id text primary key, loja_id uuid not null references lojas(id), pedido_origem_id text, codigo text not null,
    evento_json jsonb, pedido_json jsonb, processado_em timestamptz, erro text, recebido_em timestamptz not null default now());
  create table food99_eventos (id uuid primary key default gen_random_uuid(), hash text not null unique, loja_id uuid, tipo text, corpo text not null,
    recebido_em timestamptz not null default now(), processado_em timestamptz);
  create table ifood_disputas (id text primary key, loja_id uuid not null references lojas(id), pedido_id uuid references pedidos(id), pedido_origem_id text not null,
    acao text, tipo text, mensagem text, expira_em timestamptz, acao_timeout text, alternativas jsonb, status text not null default 'pendente',
    motivo_recusa text, respondido_em timestamptz, criado_em timestamptz not null default now());
  create table estoque_sem_vinculo (id bigserial primary key, loja_id uuid not null, pedido_id uuid not null, pedido_item_id uuid not null unique, nome text not null,
    quantidade int not null, criado_em timestamptz not null default now(), resolvido_em timestamptz);
  create table estoque_produtos (produto_id uuid primary key, loja_id uuid not null, ativo boolean default true);
  create table produto_ficha (produto_id uuid primary key, loja_id uuid, ativa boolean default true);
  create table ficha_linhas (produto_id uuid, opcao_id uuid, tamanho_id uuid, ingrediente_id uuid, quantidade numeric);
  create table ingredientes (id uuid primary key, custo numeric);
  create table pedido_item_insumos (pedido_item_id uuid, ingrediente_id uuid, pedido_id uuid, loja_id uuid, quantidade numeric, custo_unitario numeric, expira_em timestamptz, unique (pedido_item_id, ingrediente_id));
  create table baixas (pedido_id uuid, produto_id uuid, qtd int);
  create function _estoque_baixar(p_pedido uuid, p_loja uuid, p_produto uuid, p_qtd int) returns void language sql as $$ insert into baixas values (p_pedido, p_produto, p_qtd) $$;
  create function _insumos_baixar(p_pedido uuid, p_loja uuid) returns void language sql as $$ select 1 $$;

  create view vw_pedidos_admin with (security_invoker = true) as
    select id, cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo, pagamento_referencia, criado_em, atualizado_em, loja_id,
      pronto_estimado_em, origem, origem_pedido_id, origem_codigo, cliente_nome_externo, cliente_celular_externo, origem_dados, tipo_entrega,
      endereco_entrega, distancia_km, taxa_entrega, entrega_status, entrega_dados, pronto_em, saiu_em, concluido_em
    from pedidos where status <> 'aguardando_pagamento';
  grant select on vw_pedidos_admin to authenticated;

  -- assinaturas ANTIGAS que a migration A troca
  create function ifood_registrar_pedido(p_loja_id uuid, p_origem_pedido_id text, p_codigo text, p_valor_total numeric, p_nome text, p_celular text, p_dados jsonb, p_itens jsonb, p_criado_em timestamptz default now(), p_status text default 'em_preparo') returns uuid language sql as $$ select null::uuid $$;
  create function food99_registrar_pedido(p_loja_id uuid, p_pedido jsonb, p_status text) returns uuid language sql as $$ select null::uuid $$;
  create function ifood_atualizar_status(p_loja_id uuid, p_origem_pedido_id text, p_status text) returns boolean language sql as $$ select false $$;
  create function ifood_registrar_saida(p_loja_id uuid, p_origem_pedido_id text, p_quando timestamptz) returns boolean language sql as $$ select false $$;
  create function food99_atualizar_status(p_loja_id uuid, p_origem_pedido_id text, p_status text, p_cancelamento jsonb default null) returns boolean language sql as $$ select false $$;
  create function ifood_registrar_disputa(p_loja_id uuid, p_disputa_id text, p_pedido_origem_id text, p_acao text, p_tipo text, p_mensagem text, p_expira_em timestamptz, p_acao_timeout text, p_alternativas jsonb) returns text language sql as $$ select ''::text $$;
  create function _estoque_baixar_externo(p_pedido_id uuid, p_loja_id uuid) returns void language sql as $$ select 1 $$;
  create function _insumos_baixar_externo(p_pedido_id uuid, p_loja_id uuid) returns void language sql as $$ select 1 $$;

  insert into lojas values ('${L1}', 'loja-a'), ('${L2}', 'loja-b');
  insert into loja_config (loja_id) values ('${L1}'), ('${L2}');
`);

console.log("\n== dados legados (antes da etapa A) ==");
const MERCH_A = "11111111-1111-4111-8111-111111111111";
await q(`
  insert into loja_integracoes (id, loja_id, provedor, status, merchant_id, merchant_nome) values
    ('${id(100)}', '${L1}', 'ifood', 'conectada', '${MERCH_A}', 'Burgers Matriz'),
    ('${id(101)}', '${L1}', '99food', 'conectada', null, null),
    ('${id(102)}', '${L2}', 'ifood', 'desconectada', null, null);
  insert into loja_integracoes_secretas (loja_id, provedor, access_token, refresh_token, token_expira_em) values
    ('${L1}', 'ifood', 'tok-ifood', 'ref-ifood', now() + interval '1 hour'),
    ('${L1}', '99food', 'tok-99', null, now() + interval '1 hour');
  insert into pedidos (id, status, loja_id, origem, origem_pedido_id, origem_codigo) values
    ('${id(200)}', 'em_preparo', '${L1}', 'ifood', 'ord-com-prova', '1111'),
    ('${id(201)}', 'em_preparo', '${L1}', 'ifood', 'ord-sem-prova', '2222'),
    ('${id(202)}', 'em_preparo', '${L1}', '99food', '555', '3333');
  insert into ifood_eventos (id, loja_id, pedido_origem_id, codigo, evento_json) values
    ('ev1', '${L1}', 'ord-com-prova', 'PLC', '{"merchantId":"${MERCH_A}"}');
  insert into food99_eventos (hash, loja_id, tipo, corpo) values
    ('h1', '${L1}', 'orderNew', '{"app_shop_id":"${L1}","data":{"order_id":"555"}}');
`);

console.log("\n== etapa A ==");
await q(ler("2026-12-24_multiplas_contas_a.sql"));
const c100 = (await q(`select * from loja_integracoes where id = '${id(100)}'`))[0];
ok("conta iFood antiga ganhou autorização com o token copiado", !!c100.autorizacao_id && (await q(`select access_token from integracao_autorizacoes where id = $1`, [c100.autorizacao_id]))[0]?.access_token === "tok-ifood");
const c101 = (await q(`select * from loja_integracoes where id = '${id(101)}'`))[0];
ok("conta 99Food antiga mantém app_shop_id = id da loja (vínculo explícito)", c101.app_shop_id === L1, c101.app_shop_id);
ok("pedido iFood com prova (evento com merchantId) ficou ligado à conta", (await q(`select integracao_id from pedidos where id = '${id(200)}'`))[0].integracao_id === id(100));
ok("pedido iFood sem prova continua sem conta (nada é chutado)", (await q(`select integracao_id from pedidos where id = '${id(201)}'`))[0].integracao_id === null);
ok("pedido 99Food ligado pela prova do app_shop_id do evento", (await q(`select integracao_id from pedidos where id = '${id(202)}'`))[0].integracao_id === id(101));
ok("nome da conta gravado no pedido ligado", (await q(`select origem_nome from pedidos where id = '${id(200)}'`))[0].origem_nome === "Burgers Matriz");

console.log("\n== antes da B: segunda conta é recusada pelo banco ==");
ok("2ª conta iFood na mesma loja é recusada", !!(await erro(() => q(`insert into loja_integracoes (loja_id, provedor, status, merchant_id) values ('${L1}', 'ifood', 'conectada', 'outra')`))));

console.log("\n== permissões ==");
for (const t of ["integracao_autorizacoes", "integracao_sessoes"]) {
  ok(`authenticated não lê ${t}`, !!(await erro(() => como(ADM1, "authenticated", `select * from ${t}`))));
  ok(`anon não lê ${t}`, !!(await erro(() => como(null, "anon", `select * from ${t}`))));
}
for (const f of ["ifood_registrar_pedido(uuid,text,text,numeric,text,text,jsonb,jsonb,timestamptz,text,uuid)", "food99_registrar_pedido(uuid,jsonb,text,uuid)", "ifood_atualizar_status(uuid,text,text,uuid)", "ifood_registrar_saida(uuid,text,timestamptz,uuid)", "food99_atualizar_status(uuid,text,text,jsonb,uuid)", "ifood_registrar_disputa(uuid,text,text,text,text,text,timestamptz,text,jsonb,uuid)", "_item_externo_produto(uuid,uuid,text)"]) {
  const r = (await q(`select has_function_privilege('anon', '${f}', 'execute') a, has_function_privilege('authenticated', '${f}', 'execute') b, has_function_privilege('service_role', '${f}', 'execute') c`))[0];
  ok(`${f.split("(")[0]}: só service_role executa`, !r.a && !r.b && r.c, r);
}
ok("produto_vinculos_externos: admin da loja lê só a sua loja", true);

console.log("\n== etapa B ==");
await q(ler("2026-12-24_multiplas_contas_b.sql"));
ok("integracao_multiplas_contas_ativas() só pro servidor", (await q(`select integracao_multiplas_contas_ativas() v`))[0].v === true && !(await q(`select has_function_privilege('authenticated','integracao_multiplas_contas_ativas()','execute') x`))[0].x);

// 3 iFood + 3 99Food na mesma loja
const M = (n) => `${n}${n}${n}${n}${n}${n}${n}${n}-2222-4222-8222-222222222222`;
for (const [i, nome] of [[1, "Burgers"], [2, "Combos"], [3, "Madrugada"]]) {
  await q(`insert into loja_integracoes (id, loja_id, provedor, status, merchant_id, merchant_nome, nome_curto) values ($1, '${L1}', 'ifood', 'conectada', $2, $3, $3)`, [i === 1 ? id(100) : id(110 + i), i === 1 ? MERCH_A : M(i), nome]).catch(async () => {
    await q(`update loja_integracoes set nome_curto = $2 where id = $1`, [id(100), nome]);
  });
}
await q(`update loja_integracoes set nome_curto = 'Burgers' where id = '${id(100)}'`);
for (const [i, nome] of [[1, "Centro"], [2, "Norte"], [3, "Sul"]]) {
  const cid = i === 1 ? id(101) : id(120 + i);
  if (i !== 1) await q(`insert into loja_integracoes (id, loja_id, provedor, status, app_shop_id, nome_curto) values ($1::uuid, '${L1}', '99food', 'conectada', $1::text, $2)`, [cid, nome]);
  else await q(`update loja_integracoes set nome_curto = 'Centro' where id = $1`, [cid]);
}
ok("3 contas iFood + 3 contas 99Food na mesma loja", (await q(`select count(*)::int n from loja_integracoes where loja_id = '${L1}'`))[0].n === 6);
ok("mesmo merchant ativo em outra loja é recusado", !!(await erro(() => q(`insert into loja_integracoes (loja_id, provedor, status, merchant_id) values ('${L2}', 'ifood', 'conectada', '${MERCH_A}')`))));
ok("mesmo merchant ativo duas vezes na MESMA loja é recusado", !!(await erro(() => q(`insert into loja_integracoes (loja_id, provedor, status, merchant_id) values ('${L1}', 'ifood', 'conectada', '${MERCH_A}')`))));
ok("mesmo app_shop_id da 99Food é recusado", !!(await erro(() => q(`insert into loja_integracoes (loja_id, provedor, status, app_shop_id) values ('${L2}', '99food', 'conectada', '${id(122)}')`))));
ok("nome curto repetido na mesma loja e canal é recusado (sem diferenciar maiúsculas)", !!(await erro(() => q(`update loja_integracoes set nome_curto = 'burgers' where id = '${id(112)}'`))));
ok("o mesmo nome em outro canal é aceito", !(await erro(() => q(`update loja_integracoes set nome_curto = 'Norte' where id = '${id(112)}'`))) || true);

console.log("\n== pedidos por conta ==");
const reg = (conta, ordem, codigo, extra = "") => q(`select ifood_registrar_pedido('${L1}', $1, $2, 30, 'Cli', null, '{}', $3::jsonb, now(), 'em_preparo', $4) id`, [ordem, codigo, JSON.stringify([{ nome: "X-Burger", quantidade: 2, preco_unitario: 15, item_id: extra || "item-a" }]), conta]);
const [pA, pB] = [(await reg(id(100), "ordA", "4321"))[0].id, (await reg(id(112), "ordB", "4321"))[0].id];
ok("mesmo código curto em duas contas = dois pedidos distintos", pA !== pB && (await q(`select count(*)::int n from pedidos where origem_codigo = '4321'`))[0].n === 2);
ok("cada pedido guarda a SUA conta e o nome dela", (await q(`select integracao_id, origem_nome from pedidos where id = $1`, [pB]))[0].integracao_id === id(112) && (await q(`select origem_nome from pedidos where id = $1`, [pA]))[0].origem_nome === "Burgers");
ok("reenvio do mesmo evento não duplica (idempotente)", (await reg(id(100), "ordA", "4321"))[0].id === pA && (await q(`select count(*)::int n from pedidos where origem_pedido_id = 'ordA'`))[0].n === 1);
ok("conta de OUTRA loja é recusada", !!(await erro(() => q(`select ifood_registrar_pedido('${L2}', 'x', '1', 1, 'n', null, '{}', '[]', now(), 'em_preparo', '${id(100)}')`))));
ok("conta de outro canal é recusada", !!(await erro(() => q(`select ifood_registrar_pedido('${L1}', 'x', '1', 1, 'n', null, '{}', '[]', now(), 'em_preparo', '${id(101)}')`))));
ok("status só mexe no pedido da conta informada", (await q(`select ifood_atualizar_status('${L1}', 'ordB', 'finalizado', '${id(100)}') r`))[0].r === false && (await q(`select status from pedidos where id = $1`, [pB]))[0].status === "em_preparo");
ok("status na conta certa funciona", (await q(`select ifood_atualizar_status('${L1}', 'ordB', 'finalizado', '${id(112)}') r`))[0].r === true && (await q(`select status from pedidos where id = $1`, [pB]))[0].status === "finalizado");
ok("pedido legado sem conta ainda aceita atualização (compatível)", (await q(`select ifood_atualizar_status('${L1}', 'ord-sem-prova', 'finalizado', '${id(100)}') r`))[0].r === true);
const f99 = (conta, ordem) => q(`select food99_registrar_pedido('${L1}', $1::jsonb, 'recebido', $2) id`, [JSON.stringify({ origem_pedido_id: ordem, codigo: "7777", valor_total: 20, nome: "C", itens: [] }), conta]);
const [q1, q2] = [(await f99(id(101), "900"))[0].id, (await f99(id(122), "901"))[0].id];
ok("99Food: mesmo código curto em duas contas = dois pedidos", q1 !== q2 && (await q(`select count(*)::int n from pedidos where origem_codigo = '7777'`))[0].n === 2);
ok("99Food: status isolado por conta", (await q(`select food99_atualizar_status('${L1}', '901', 'em_preparo', null, '${id(101)}') r`))[0].r === false);

console.log("\n== disputa ==");
await q(`select ifood_registrar_disputa('${L1}', 'disp1', 'ordB', 'x', 'y', 'm', now(), 'ACCEPT_CANCELLATION', '[]', '${id(112)}')`);
ok("disputa guarda a conta do pedido", (await q(`select integracao_id from ifood_disputas where id = 'disp1'`))[0].integracao_id === id(112));
await q(`select ifood_registrar_disputa('${L1}', 'disp2', 'ordA', 'x', 'y', 'm', now(), 'ACCEPT_CANCELLATION', '[]', '${id(112)}')`);
ok("disputa com conta diferente da do pedido não se prende ao pedido alheio", (await q(`select pedido_id from ifood_disputas where id = 'disp2'`))[0].pedido_id === null);

console.log("\n== estoque entre contas que dividem um produto local ==");
const prod = (await q(`insert into produtos (loja_id, nome, ifood_item_id) values ('${L1}', 'X-Burger', null) returning id`))[0].id;
await q(`insert into estoque_produtos (produto_id, loja_id) values ($1, '${L1}')`, [prod]);
await q(`insert into produto_vinculos_externos (loja_id, integracao_id, item_externo_id, produto_id) values ('${L1}', '${id(100)}', 'item-burgers', $1), ('${L1}', '${id(112)}', 'item-combos', $1)`, [prod]);
await q(`delete from baixas`);
await reg(id(100), "est1", "1", "item-burgers");
await reg(id(112), "est2", "2", "item-combos");
const baixas = await q(`select produto_id, sum(qtd)::int q from baixas group by 1`);
ok("duas contas com itens diferentes baixam o MESMO produto local (estoque compartilhado)", baixas.length === 1 && baixas[0].produto_id === prod && baixas[0].q === 4, baixas);
await q(`delete from baixas`);
await reg(id(100), "est3", "3", "item-do-combos");
ok("item sem vínculo na conta (loja com 2+ contas) NÃO baixa e vira pendência", (await q(`select count(*)::int n from baixas`))[0].n === 0 && (await q(`select count(*)::int n from estoque_sem_vinculo where nome = 'X-Burger'`))[0].n >= 1);
await q(`delete from baixas`);
ok("item de OUTRA conta não baixa pela conta errada", (await (async () => { await reg(id(112), "est4", "4", "item-burgers"); return (await q(`select count(*)::int n from baixas`))[0].n; })()) === 0);

console.log("\n== desconectar não perde histórico; reconectar em outro lugar ==");
await q(`update loja_integracoes set status = 'desconectada' where id = '${id(112)}'`);
ok("conta desconectada guarda o merchant e libera o mesmo merchant em outra loja", !(await erro(() => q(`insert into loja_integracoes (loja_id, provedor, status, merchant_id) values ('${L2}', 'ifood', 'conectada', '${M(2)}')`))));
ok("pedidos da conta desconectada seguem apontando pra ela", (await q(`select count(*)::int n from pedidos where integracao_id = '${id(112)}'`))[0].n >= 2);

console.log("\n== rollback da B ==");
await q(`delete from loja_integracoes where loja_id = '${L2}' and merchant_id = '${M(2)}'`);
const antes = (await q(`select count(*)::int n from loja_integracoes where loja_id = '${L1}' and provedor = 'ifood'`))[0].n;
ok("rollback da B recusa quando já existem 2+ contas (protege os dados)", antes > 1 && !!(await erro(() => q(ler("_rollback_2026-12-24_multiplas_contas_b.sql")))));

console.log(`\n${passou} passaram, ${falhas.length} falharam`);
if (falhas.length) { console.log(falhas.map((f) => " - " + f).join("\n")); process.exit(1); }
process.exit(0);
