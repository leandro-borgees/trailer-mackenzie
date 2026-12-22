// Comissão da plataforma (migration 2026-12-30) num Postgres 17 descartável. Mesmas variáveis e fixture de ../estoque.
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
const aqui = dirname(fileURLToPath(import.meta.url));
const repo = join(aqui, "..", "..", "..");
const ler = (...p) => readFileSync(join(repo, "supabase", ...p), "utf8");

const porta = 54997;
const dados = mkdtempSync(join(tmpdir(), "comissao-pg-"));
execFileSync(join(PG_BIN, "initdb"), ["-D", dados, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C"], { stdio: "ignore" });
execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dados, "-w", "-l", join(dados, "log.txt"), "-o", `-p ${porta} -c fsync=off`, "start"], { stdio: "ignore" });
process.on("exit", () => {
  try { execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dados, "-m", "immediate", "stop"], { stdio: "ignore" }); } catch {}
  try { rmSync(dados, { recursive: true, force: true }); } catch {}
});
const db = new pg.Client({ host: "127.0.0.1", port: porta, user: "postgres", database: "postgres" });
await db.connect();
const q = async (sql, p = []) => (await db.query(sql, p)).rows;

await db.query(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  set check_function_bodies = off;
`);
await db.query(ler("tests", "estoque", "fixture", "tabelas.sql"));
await db.query(ler("tests", "estoque", "fixture", "funcoes.sql"));
await db.query(ler("migrations-aplicadas", "_backup_ifood_registrar_pedido_antes_estoque.sql"));
await db.query(ler("migrations-aplicadas", "2026-12-17_estoque.sql"));

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [L, C, P0, P1, P2] = [1, 2, 3, 4, 5].map(id);
await db.query(`insert into lojas (id, slug, nome) values ('${L}','a','A');
  insert into perfis (id, nome, sobrenome, celular) values ('${C}','C','C','1')`);
for (const p of [P0, P1, P2])
  await db.query(`insert into pedidos (id, loja_id, cliente_id, valor_total, pagamento_gateway, pagamento_metodo, status) values ($1,$2,$3,20,'mercado_pago','pix','aguardando_pagamento')`, [p, L, C]);
const transacao = (p) => db.query(`insert into transacoes (pedido_id, loja_id, cliente_id, valor, gateway, status) values ($1,$2,$3,20,'mercado_pago','aprovado')`, [p, L, C]);
const ler1 = async (p) => (await q(`select taxa_gateway, comissao_plataforma, valor_liquido, taxa_pendente from transacoes where pedido_id = $1`, [p]))[0];

let falhas = 0;
const ok = (nome, cond, obtido) => {
  console.log(`${cond ? "  passou " : "  FALHOU "} ${nome}${cond ? "" : " -> " + JSON.stringify(obtido)}`);
  if (!cond) falhas++;
};

await transacao(P0);
await db.query(`select registrar_taxa_gateway($1, 0.20)`, [P0]);
await db.query(ler("migrations-pendentes", "2026-12-30_comissao_plataforma.sql"));
let t = await ler1(P0);
ok("venda antiga: líquido igual ao de antes, comissão zero", t.valor_liquido === "19.80" && t.comissao_plataforma === "0.00", t);

await transacao(P1);
await db.query(`select registrar_taxa_e_comissao($1, 0.20, 0.85)`, [P1]);
await db.query(`select registrar_taxa_e_comissao($1, 9, 9)`, [P1]);
t = await ler1(P1);
ok("transação antes da taxa: separa e desconta uma vez só", t.taxa_gateway === "0.20" && t.comissao_plataforma === "0.85" && t.valor_liquido === "18.95" && t.taxa_pendente === false, t);

await db.query(`select registrar_taxa_e_comissao($1, 0.20, 0.85)`, [P2]);
await transacao(P2);
t = await ler1(P2);
ok("taxa antes da transação (gatilho)", t.valor_liquido === "18.95" && t.comissao_plataforma === "0.85", t);

const [{ anon }] = await q(`select has_function_privilege('authenticated', 'registrar_taxa_e_comissao(uuid,numeric,numeric)', 'execute') as anon`);
ok("cliente logado não grava comissão", anon === false, anon);

await db.query(ler("migrations-pendentes", "_rollback_2026-12-30_comissao_plataforma.sql"));
const [v] = await q(`select valor_liquido from transacoes where pedido_id = $1`, [P1]);
ok("rollback: líquido volta a valor - taxa", v.valor_liquido === "19.80", v);
await db.query(ler("migrations-pendentes", "2026-12-30_comissao_plataforma.sql"));
ok("reaplica depois do rollback", true);

await db.end();
console.log(falhas ? `${falhas} falha(s)` : "tudo passou");
process.exit(falhas ? 1 : 0);
