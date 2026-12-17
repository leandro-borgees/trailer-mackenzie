// Regressão da migration 2026-12-19_expedicao num Postgres 17 descartável.
// Uso: PG_BIN=<pasta com postgres/initdb/pg_ctl> PG_DEPS=<pasta com o pacote npm `pg`> node supabase/tests/expedicao/rodar.mjs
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
const porta = 54996;
const dados = mkdtempSync(join(tmpdir(), "expedicao-pg-"));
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
const [L1, ADM1, ADM2] = [1, 3, 4].map(id);
await q(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  create function is_admin_da_loja(p_loja_id uuid) returns boolean language sql stable as $$ select auth.uid() = '${ADM1}'::uuid and p_loja_id = '${L1}'::uuid $$;
  create table loja_config (loja_id uuid primary key, tempo_preparo_minutos int default 20, entrega_acrescimo_min int default 20);
  create table pedidos (
    id uuid primary key default gen_random_uuid(), cliente_id uuid, status text not null, valor_total numeric default 0,
    pagamento_gateway text, pagamento_metodo text, pagamento_referencia text, criado_em timestamptz default now(), atualizado_em timestamptz default now(),
    loja_id uuid not null, pronto_estimado_em timestamptz, origem text not null default 'proprio', origem_pedido_id text, origem_codigo text,
    cliente_nome_externo text, cliente_celular_externo text, origem_dados jsonb, tipo_entrega text not null default 'retirada',
    endereco_entrega jsonb, distancia_km numeric, taxa_entrega numeric default 0, entrega_status text, entrega_dados jsonb);
  insert into loja_config (loja_id) values ('${L1}');
  create view vw_pedidos_admin with (security_invoker = true) as
    select id, cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo, pagamento_referencia, criado_em, atualizado_em, loja_id,
      pronto_estimado_em, origem, origem_pedido_id, origem_codigo, cliente_nome_externo, cliente_celular_externo, origem_dados, tipo_entrega,
      endereco_entrega, distancia_km, taxa_entrega, entrega_status, entrega_dados from pedidos where status <> 'aguardando_pagamento';
`);
let passou = 0; const falhas = [];
const ok = (nome, cond, obtido = "") => { if (cond) { passou++; console.log("  passou  " + nome); } else { falhas.push(nome); console.log("  FALHOU  " + nome + "  -> " + JSON.stringify(obtido)); } };
const erro = async (f) => { try { await f(); return null; } catch (e) { await db.query("rollback").catch(() => {}); return e.message; } };
const como = async (uid, sql, p = [], role = "authenticated") => {
  await q(`set test.uid = '${uid ?? ""}'; set role ${role};`);
  try { return await q(sql, p); } finally { await db.query(`reset role; set test.uid = '';`).catch(() => {}); }
};
const novo = async (campos = {}) => {
  const c = { status: "em_preparo", loja_id: L1, ...campos };
  const k = Object.keys(c);
  return (await q(`insert into pedidos (${k}) values (${k.map((_, i) => "$" + (i + 1))}) returning id`, Object.values(c)))[0].id;
};
const ped = async (p) => (await q(`select * from pedidos where id = $1`, [p]))[0];
const status = (p, s, uid = ADM1) => como(uid, `select atualizar_status_pedido($1, $2)`, [p, s]);
const entrega = (p, s, uid = ADM1) => como(uid, `select atualizar_entrega_pedido($1, $2)`, [p, s]);
const resp = async (p, nome, visto, uid = ADM1) => (await como(uid, `select pedido_definir_responsavel($1, $2, $3) r`, [p, nome, visto]))[0].r;
const propria = { tipo_entrega: "entrega", entrega_status: "aguardando_despacho" };

const antigo = await novo({ status: "finalizado" });
let e = await erro(() => q(ler("2026-12-19_expedicao.sql")));
ok("a migration roda inteira", e === null, e);
if (e) process.exit(1);

console.log("\n== horários");
ok("pedido antigo fica sem horário inventado", (await ped(antigo)).pronto_em === null);
let p = await novo();
await status(p, "finalizado");
let r = await ped(p);
ok("pronto grava pronto_em, sem saída nem conclusão", r.pronto_em && !r.saiu_em && !r.concluido_em, r);
const t1 = r.pronto_em.getTime();
await status(p, "finalizado");
ok("repetir pronto não muda o horário", (await ped(p)).pronto_em.getTime() === t1);
await status(p, "retirado");
r = await ped(p);
ok("retirada grava conclusão", !!r.concluido_em);
const t2 = r.concluido_em.getTime();
ok("duplo clique em retirada é aceito sem erro", (await erro(() => status(p, "retirado"))) === null);
ok("duplo clique não regrava o horário", (await ped(p)).concluido_em.getTime() === t2);
p = await novo(propria);
await entrega(p, "a_caminho");
r = await ped(p);
ok("saída direto do preparo grava pronto e saída", r.pronto_em && r.saiu_em, r);
ok("saída repetida é recusada", !!(await erro(() => entrega(p, "a_caminho"))));
await entrega(p, "entregue");
r = await ped(p);
ok("entregue grava conclusão e mantém a saída", r.status === "retirado" && r.concluido_em && r.saiu_em);

console.log("\n== pedido encerrado");
p = await novo();
await status(p, "cancelado");
ok("cancelado não vira retirado", /encerrado/.test((await erro(() => status(p, "retirado"))) ?? ""));
ok("continua cancelado", (await ped(p)).status === "cancelado");
ok("admin de outra loja segue recusado", !!(await erro(async () => status(await novo(), "finalizado", ADM2))));

console.log("\n== responsável");
p = await novo({ ...propria, status: "finalizado" });
let x = await resp(p, "  João  ", null);
r = await ped(p);
ok("grava o nome aparado", x.status === "ok" && r.entrega_dados.responsavel === "João", x);
ok("o pedido continua em Prontos", r.status === "finalizado" && r.entrega_status === "aguardando_despacho" && !r.saiu_em);
x = await resp(p, "Maria", null);
ok("quem viu vazio não sobrescreve o João", x.status === "mudou" && x.responsavel === "João", x);
x = await resp(p, "João", null);
ok("repetir o mesmo nome é idempotente", x.status === "ok", x);
x = await resp(p, "Maria", "João");
ok("quem viu João troca para Maria", x.status === "ok" && x.responsavel === "Maria", x);
x = await resp(p, "", "Maria");
ok("nome vazio remove", x.status === "ok" && x.responsavel === null && !(await ped(p)).entrega_dados.responsavel, x);
ok("nome longo é recusado", /60/.test((await erro(() => resp(p, "x".repeat(61), null))) ?? ""));
ok("admin de outra loja é recusado", !!(await erro(() => resp(p, "Zé", null, ADM2))));
ok("anon é recusado", /permission denied/.test((await erro(() => como(null, `select pedido_definir_responsavel($1, 'Zé', null)`, [p], "anon"))) ?? ""));
await entrega(p, "a_caminho");
ok("depois da saída não dá pra trocar", /Prontos/.test((await erro(() => resp(p, "Zé", null))) ?? ""));
ok("retirada não aceita responsável", /não é da loja/.test((await erro(async () => resp(await novo({ status: "finalizado" }), "Zé", null))) ?? ""));

console.log("\n== saída confirmada pelo iFood");
const saida = async (oid, quando = "2026-12-17T19:30:00Z") => (await como(null, `select ifood_registrar_saida($1, $2, $3) r`, [L1, oid, quando], "service_role"))[0].r;
p = await novo({ origem: "ifood", origem_pedido_id: "mk", origem_dados: { tipo: "entrega" }, status: "finalizado" });
ok("entregador do iFood: grava a hora do evento", (await saida("mk")) === true && (await ped(p)).saiu_em.toISOString() === "2026-12-17T19:30:00.000Z");
ok("e não inventa entrega_status", (await ped(p)).entrega_status === null);
ok("evento repetido não muda nada", (await saida("mk", "2026-12-17T20:00:00Z")) === false);
p = await novo({ origem: "ifood", origem_pedido_id: "loja", origem_dados: { tipo: "entrega", entregue_por: "MERCHANT" }, status: "finalizado" });
await saida("loja");
ok("entrega da loja despachada pelo Gestor do iFood: fica a caminho", (await ped(p)).entrega_status === "a_caminho");
p = await novo({ origem: "ifood", origem_pedido_id: "ret", origem_dados: { tipo: "retirada" }, status: "finalizado" });
ok("retirada do iFood é ignorada", (await saida("ret")) === false);
p = await novo({ origem: "ifood", origem_pedido_id: "fim", origem_dados: { tipo: "entrega" }, status: "retirado" });
ok("evento atrasado, pedido já concluído: ignorado", (await saida("fim")) === false);
ok("admin logado não chama a função do iFood", /permission denied/.test((await erro(() => como(ADM1, `select ifood_registrar_saida($1, 'mk', now())`, [L1]))) ?? ""));

console.log("\n== dois operadores, duas conexões");
const c2 = await conectar();
const corrida = async (pedidoId, primeiro, segundo) => {
  await db.query(`begin; set local test.uid = '${ADM1}'; set local role authenticated;`);
  await db.query(primeiro, [pedidoId]);
  await c2.query(`set test.uid = '${ADM1}'; set role authenticated;`);
  const b = c2.query(segundo, [pedidoId]).then(() => null, (err) => err.message);
  const esperou = await Promise.race([b.then(() => false), new Promise((ok_) => setTimeout(() => ok_(true), 400))]);
  await db.query("commit");
  const res = await b;
  await c2.query(`reset role; set test.uid = '';`);
  return { esperou, erro: res };
};
p = await novo({ ...propria, status: "finalizado" });
let c = await corrida(p, `select atualizar_entrega_pedido($1, 'a_caminho')`, `select atualizar_entrega_pedido($1, 'a_caminho')`);
ok("duas saídas ao mesmo tempo: a segunda espera", c.esperou, c);
ok("duas saídas ao mesmo tempo: a segunda é recusada", /não pode sair/.test(c.erro ?? ""), c);
p = await novo({ status: "em_preparo" });
c = await corrida(p, `select atualizar_status_pedido($1, 'cancelado')`, `select atualizar_status_pedido($1, 'finalizado')`);
ok("cancelar x marcar pronto: o segundo espera e é recusado", c.esperou && /encerrado/.test(c.erro ?? ""), c);
ok("cancelar x marcar pronto: fica cancelado", (await ped(p)).status === "cancelado");
p = await novo({ ...propria, status: "finalizado" });
c = await corrida(p, `select atualizar_entrega_pedido($1, 'a_caminho')`, `select pedido_definir_responsavel($1, 'Zé', null)`);
ok("saída x definir entregador: o segundo espera e é recusado", c.esperou && /Prontos/.test(c.erro ?? ""), c);
await c2.end();

console.log("\n== rollback");
e = await erro(() => q(ler("_rollback_2026-12-19_expedicao.sql")));
ok("o rollback roda", e === null, e);
p = await novo();
ok("status continua funcionando depois do rollback", (await erro(() => status(p, "finalizado"))) === null);
ok("as colunas sumiram", !("pronto_em" in (await ped(p))));

console.log(`\n${passou} passaram, ${falhas.length} falharam`);
for (const f of falhas) console.log("  - " + f);
await db.end();
process.exit(falhas.length ? 1 : 0);
