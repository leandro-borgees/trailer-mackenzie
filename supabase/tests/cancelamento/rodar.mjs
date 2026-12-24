// Migration de cancelamento/estorno num Postgres 17 descartável.
// Uso: PG_BIN=<pasta com postgres/initdb/pg_ctl> PG_DEPS=<pasta com o pacote npm `pg`> node supabase/tests/cancelamento/rodar.mjs
import { readFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const { PG_BIN, PG_DEPS } = process.env;
if (!PG_BIN || !PG_DEPS) { console.error("Defina PG_BIN e PG_DEPS."); process.exit(2); }
const pg = createRequire(join(PG_DEPS, "package.json"))("pg");
const sup = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const nome = "2027-01-04_cancelamento_estorno.sql";
const pasta = existsSync(join(sup, "migrations-aplicadas", nome)) ? "migrations-aplicadas" : "migrations-pendentes";
const sql = (n) => readFileSync(join(sup, pasta, n), "utf8");
const porta = 54997;
const dados = mkdtempSync(join(tmpdir(), "cancel-pg-"));
execFileSync(join(PG_BIN, "initdb"), ["-D", dados, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C"], { stdio: "ignore" });
execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dados, "-w", "-l", join(dados, "log.txt"), "-o", `-p ${porta} -c fsync=off`, "start"], { stdio: "ignore" });
process.on("exit", () => {
  try { execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dados, "-m", "immediate", "stop"], { stdio: "ignore" }); } catch {}
  try { rmSync(dados, { recursive: true, force: true }); } catch {}
});
const db = new pg.Client({ host: "127.0.0.1", port: porta, user: "postgres", database: "postgres" });
await db.connect();
const q = async (s, p = []) => (await db.query(s, p)).rows;

await q(`
  create role anon; create role authenticated;
  create table pedidos (id uuid primary key default gen_random_uuid(), loja_id uuid, cliente_id uuid, status text, valor_total numeric(10,2),
    origem text default 'proprio', pagamento_gateway text default 'mercado_pago', pagamento_metodo text, criado_em timestamptz default now(),
    estoque_pendente_em timestamptz, estorno_pendente_em timestamptz, estorno_feito_em timestamptz);
  create table transacoes (pedido_id uuid primary key, loja_id uuid, cliente_id uuid, valor numeric, gateway text, metodo text, status text, estorno_status text, atualizado_em timestamptz);
  create table clientes_loja (loja_id uuid, cliente_id uuid, pedidos int, total_gasto numeric, primeiro_pedido_em timestamptz, ultimo_pedido_em timestamptz, atualizado_em timestamptz, primary key (loja_id, cliente_id));
  create function _antes() returns trigger language plpgsql as $$ begin
    select case when estorno_feito_em is not null then 'feito' when estorno_pendente_em is not null then 'pendente' end into new.estorno_status from pedidos where id = new.pedido_id;
    return new; end $$;
  create trigger t_antes before insert on transacoes for each row execute function _antes();
`);
// parte do estado que está no ar (o rollback) e aplica a migration por cima
await q(sql("_rollback_" + nome));
await q(`
  create trigger pedidos_estoque_estorno before update of status on pedidos for each row execute function _estoque_marcar_estorno();
  create trigger trg_sincroniza after insert or update of status on pedidos for each row execute function sincroniza_cliente_e_transacao_pedido();
`);
await q(sql(nome));

let passou = 0; const falhas = [];
const ok = (n, c) => { if (c) { passou++; console.log("  passou  " + n); } else { falhas.push(n); console.log("  FALHOU  " + n); } };
const loja = "11111111-1111-1111-1111-111111111111";
let cli = 0;
const novo = async ({ origem = "proprio", cliente = `22222222-2222-2222-2222-${String(++cli).padStart(12, "0")}`, total = 30, pendente = false } = {}) =>
  (await q("insert into pedidos (loja_id, cliente_id, status, valor_total, origem, estoque_pendente_em) values ($1,$2,'aguardando_pagamento',$3,$4,$5) returning id, cliente_id", [loja, cliente, total, origem, pendente ? new Date() : null]))[0];
const status = (id, s) => q("update pedidos set status=$2 where id=$1", [id, s]);
const ped = async (id) => (await q("select * from pedidos where id=$1", [id]))[0];
const tx = async (id) => (await q("select * from transacoes where pedido_id=$1", [id]))[0];
const cl = async (c) => (await q("select * from clientes_loja where cliente_id=$1", [c]))[0];

let p = await novo();
await status(p.id, "cancelado");
ok("não pago cancelado: sem transação, sem cliente, sem estorno", !(await tx(p.id)) && !(await cl(p.cliente_id)) && !(await ped(p.id)).estorno_pendente_em);
await status(p.id, "cancelado");
ok("cancelar de novo continua sem transação", !(await tx(p.id)));
const depois = await novo({ cliente: p.cliente_id, total: 50 });
await status(depois.id, "em_preparo");
ok("o total do cliente não soma o cancelado sem pagar", (await cl(p.cliente_id)).pedidos === 1 && Number((await cl(p.cliente_id)).total_gasto) === 50);

p = await novo(); await status(p.id, "em_preparo"); await status(p.id, "cancelado");
ok("pago cancelado: estorno pendente no pedido e na transação", !!(await ped(p.id)).estorno_pendente_em && (await tx(p.id)).estorno_status === "pendente" && (await tx(p.id)).status === "cancelado");

p = await novo({ pendente: true }); await status(p.id, "cancelado");
ok("pago sem estoque: estorno pendente", !!(await ped(p.id)).estorno_pendente_em && (await tx(p.id)).estorno_status === "pendente");

for (const origem of ["balcao", "ifood", "99food"]) {
  p = await novo({ origem }); await status(p.id, "em_preparo"); await status(p.id, "cancelado");
  ok(`${origem}: sem estorno pendente`, !(await ped(p.id)).estorno_pendente_em);
}

p = await novo(); await status(p.id, "em_preparo"); await status(p.id, "cancelado");
await q("update pedidos set estorno_feito_em = now() where id=$1", [p.id]);
await q("update transacoes set estorno_status = 'feito' where pedido_id=$1", [p.id]);
await status(p.id, "cancelado");
ok("estorno confirmado continua confirmado", (await tx(p.id)).estorno_status === "feito");

await q(sql("_rollback_" + nome));
p = await novo(); await status(p.id, "em_preparo"); await status(p.id, "cancelado");
ok("rollback: volta a não marcar estorno", !(await ped(p.id)).estorno_pendente_em);

console.log(`\n${passou} passaram, ${falhas.length} falharam`);
await db.end();
process.exit(falhas.length ? 1 : 0);
