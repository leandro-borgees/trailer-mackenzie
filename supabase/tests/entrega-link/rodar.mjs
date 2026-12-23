// Regressão da migration 2026-12-30_entrega_link_entregador num Postgres 17 descartável.
// Uso: PG_BIN=<pasta com postgres/initdb/pg_ctl> PG_DEPS=<pasta com o pacote npm `pg`> node supabase/tests/entrega-link/rodar.mjs
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const { PG_BIN, PG_DEPS } = process.env;
if (!PG_BIN || !PG_DEPS) { console.error("Defina PG_BIN e PG_DEPS."); process.exit(2); }
const pg = createRequire(join(PG_DEPS, "package.json"))("pg");
const migs = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "migrations-pendentes");
const ler = (n) => readFileSync(join(migs, n), "utf8");
const porta = 54997;
const dados = mkdtempSync(join(tmpdir(), "entrega-link-pg-"));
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
await q(`
  create role anon; create role authenticated; create role service_role bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  create function is_admin_da_loja(p uuid) returns boolean language sql stable as $$ select false $$;
  create table pedidos (id uuid primary key default gen_random_uuid(), loja_id uuid default gen_random_uuid(), tipo_entrega text, status text,
    entrega_status text, origem text default 'proprio', entrega_dados jsonb, atualizado_em timestamptz default now());
`);
await q(ler("2026-12-30_entrega_link_entregador.sql"));
let passou = 0; const falhas = [];
const ok = (nome, cond, obtido = "") => { if (cond) { passou++; console.log("  passou  " + nome); } else { falhas.push(nome); console.log("  FALHOU  " + nome + " -> " + JSON.stringify(obtido)); } };
const novo = async (tipo, status, entrega, dados = null) => (await q("insert into pedidos (tipo_entrega, status, entrega_status, entrega_dados) values ($1,$2,$3,$4) returning id", [tipo, status, entrega, dados]))[0].id;
const entregar = async (id) => (await q("select entregar_pedido_por_link($1) r", [id]))[0].r;
const ocorrencia = async (id) => (await q("select registrar_ocorrencia_entrega($1,'ausente') r", [id]))[0].r;

const a = await novo("entrega", "finalizado", "a_caminho");
ok("registra problema em rota", await ocorrencia(a));
ok("problema repetido não duplica", (await ocorrencia(a)) && (await q("select count(*)::int n from entrega_ocorrencias"))[0].n === 1);
ok("conclui em rota", (await entregar(a)) === "ok");
ok("vira retirado/entregue", (await q("select status||'/'||entrega_status s from pedidos where id=$1", [a]))[0].s === "retirado/entregue");
ok("clique duplo", (await entregar(a)) === "ja_entregue");
ok("problema depois de encerrado é recusado", !(await ocorrencia(a)));
const deFora = await novo("entrega", "finalizado", "a_caminho");
await q("update pedidos set origem='ifood' where id=$1", [deFora]);
ok("pedido do iFood não conclui pelo link", (await entregar(deFora)) === "indisponivel");
ok("cancelado não conclui", (await entregar(await novo("entrega", "cancelado", "a_caminho"))) === "indisponivel");
ok("sem sair não conclui", (await entregar(await novo("entrega", "finalizado", "aguardando_despacho"))) === "indisponivel");
ok("retirada não conclui", (await entregar(await novo("retirada", "finalizado", "a_caminho"))) === "indisponivel");
ok("entregador do iFood ativo não conclui", (await entregar(await novo("entrega", "finalizado", "a_caminho", { ifood: { estado: "procurando" } }))) === "indisponivel");
ok("entrega do iFood cancelada libera", (await entregar(await novo("entrega", "finalizado", "a_caminho", { ifood: { estado: "cancelada" } }))) === "ok");

const b = await novo("entrega", "finalizado", "a_caminho");
const outro = await conectar();
await db.query("begin");
await db.query("select entregar_pedido_por_link($1)", [b]);
const segundo = outro.query("select entregar_pedido_por_link($1) r", [b]);
await new Promise((r) => setTimeout(r, 200));
await db.query("commit");
ok("confirmação simultânea: a segunda vê já entregue", (await segundo).rows[0].r === "ja_entregue");
await outro.end();

for (const role of ["anon", "authenticated"]) for (const f of ["entregar_pedido_por_link(uuid)", "registrar_ocorrencia_entrega(uuid,text)"]) {
  ok(role + " não executa " + f, !(await q("select has_function_privilege($1,$2,'execute') p", [role, f]))[0].p);
}
await q(ler("_rollback_2026-12-30_entrega_link_entregador.sql"));
ok("rollback remove tudo", (await q("select to_regclass('entrega_ocorrencias') t"))[0].t === null);
console.log(`${passou} passaram, ${falhas.length} falharam`);
await db.end();
process.exit(falhas.length ? 1 : 0);
