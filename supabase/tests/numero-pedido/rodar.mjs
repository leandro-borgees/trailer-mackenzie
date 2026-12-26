// Número curto do pedido (migration 2027-01-08) num Postgres 17 descartável. Mesmas variáveis de ../estoque (ver o README de lá).
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const { PG_BIN, PG_DEPS } = process.env;
if (!PG_BIN || !PG_DEPS) {
  console.error("Defina PG_BIN e PG_DEPS (ver ../estoque/README.md).");
  process.exit(2);
}
const pg = createRequire(join(PG_DEPS, "package.json"))("pg");
const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const ler = (p) => readFileSync(join(repo, p), "utf8");

const porta = 54988;
const dados = mkdtempSync(join(tmpdir(), "numero-pg-"));
execFileSync(join(PG_BIN, "initdb"), ["-D", dados, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C"], { stdio: "ignore" });
execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dados, "-w", "-l", join(dados, "log.txt"), "-o", `-p ${porta} -c fsync=off`, "start"], { stdio: "ignore" });
process.on("exit", () => {
  try { execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dados, "-m", "immediate", "stop"], { stdio: "ignore" }); } catch {}
  try { rmSync(dados, { recursive: true, force: true }); } catch {}
});
const db = new pg.Client({ host: "127.0.0.1", port: porta, user: "postgres", database: "postgres" });
await db.connect();
const q = async (sql) => (await db.query(sql)).rows;

let falhas = 0;
const ok = (nome, cond, obtido) => {
  console.log((cond ? "passou  " : "FALHOU  ") + nome + (cond ? "" : " -> " + JSON.stringify(obtido)));
  if (!cond) falhas++;
};

const COLUNAS = "cliente_id uuid, valor_total numeric, pagamento_gateway text, pagamento_metodo text, pagamento_referencia text, criado_em timestamptz default now(), atualizado_em timestamptz, loja_id uuid, pronto_estimado_em timestamptz, origem text, origem_pedido_id text, origem_codigo text, cliente_nome_externo text, cliente_celular_externo text, origem_dados jsonb, tipo_entrega text, endereco_entrega jsonb, distancia_km numeric, taxa_entrega numeric, entrega_status text, entrega_dados jsonb, pronto_em timestamptz, saiu_em timestamptz, concluido_em timestamptz, integracao_id uuid, origem_nome text, canal text, cupom_desconto numeric";
await db.query(`create role anon; create role authenticated; create role cliente login;
  create table pedidos (id uuid primary key default gen_random_uuid(), status text not null, ${COLUNAS});
  insert into pedidos (status) values ('retirado'), ('em_preparo'), ('aguardando_pagamento');`);
await db.query(ler("supabase/migrations-aplicadas/2027-01-08_numero_pedido.sql"));

const antigos = (await q("select numero from pedidos order by numero")).map((r) => Number(r.numero));
ok("pedidos antigos ganham número a partir de 1001", JSON.stringify(antigos) === "[1001,1002,1003]", antigos);
await db.query("grant insert on pedidos to cliente");
await db.query("set role cliente");
await db.query("insert into pedidos (status) values ('recebido')");
await db.query("reset role");
ok("quem só pode inserir o pedido também recebe o próximo número", (await q("select max(numero) m from pedidos"))[0].m === "1004");
ok("a view do admin traz o número e não mostra o que não foi pago", (await q("select count(numero) n from vw_pedidos_admin"))[0].n === "3");
ok("a view segue com security_invoker", (await q("select reloptions r from pg_class where relname='vw_pedidos_admin'"))[0].r?.includes("security_invoker=true"));
await db.query(ler("supabase/migrations-aplicadas/_rollback_2027-01-08_numero_pedido.sql"));
ok("o rollback tira a coluna", (await q("select count(*) n from information_schema.columns where table_name='pedidos' and column_name='numero'"))[0].n === "0");

await db.end();
process.exit(falhas ? 1 : 0);
