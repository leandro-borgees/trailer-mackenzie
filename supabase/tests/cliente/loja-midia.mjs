// Capa e logo (2027-01-05) num Postgres 17 descartável, com as policies reais de loja_config.
// Uso: PG_BIN=<...> PG_DEPS=<...> node supabase/tests/cliente/loja-midia.mjs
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
const pasta = existsSync(join(sup, "migrations-aplicadas", "2027-01-05_loja_midia.sql")) ? "migrations-aplicadas" : "migrations-pendentes";
const ler = (n) => readFileSync(join(sup, pasta, n), "utf8");
const porta = 54998;
const dados = mkdtempSync(join(tmpdir(), "midia-pg-"));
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
  grant usage on schema public to anon, authenticated;
  create table loja_config (loja_id uuid primary key default gen_random_uuid());
  grant select, update on loja_config to anon, authenticated;
  alter table loja_config enable row level security;
  create function is_admin_da_loja(p uuid) returns boolean language sql stable as $$ select p::text = current_setting('app.loja', true) $$;
  create policy "loja_config: leitura publica" on loja_config for select using (true);
  create policy "loja_config: admin da loja atualiza" on loja_config for update using (is_admin_da_loja(loja_id));
`);
let passou = 0; const falhas = [];
const ok = (n, c) => { if (c) { passou++; console.log("  passou  " + n); } else { falhas.push(n); console.log("  FALHOU  " + n); } };
const recusa = async (sql) => { try { await q(sql); return false; } catch { return true; } };
const loja = (await q("insert into loja_config default values returning loja_id"))[0].loja_id;
await q(ler("2027-01-05_loja_midia.sql"));
const gravar = () => q("update loja_config set logo_url = 'l', capa_url = 'c' where loja_id = $1 returning 1", [loja]);
await q("set role authenticated");
ok("outro usuário logado não altera nada", (await gravar()).length === 0);
await q(`set app.loja = '${loja}'`);
ok("admin da loja grava", (await gravar()).length === 1);
await q("reset role"); await q("set app.loja = ''"); await q("set role anon");
ok("visitante lê", (await q("select logo_url, capa_url from loja_config"))[0].logo_url === "l");
ok("visitante não altera", (await gravar()).length === 0);
await q("reset role");
await q(ler("_rollback_2027-01-05_loja_midia.sql"));
ok("rollback tira as colunas", await recusa("select logo_url from loja_config"));
await q(ler("2027-01-05_loja_midia.sql"));
ok("reaplica", (await q("select logo_url from loja_config"))[0].logo_url === null);
await db.end();
console.log(`\n${passou} passaram, ${falhas.length} falharam`);
process.exit(falhas.length ? 1 : 0);
