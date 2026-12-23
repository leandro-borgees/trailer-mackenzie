// Regressão da migration 2026-12-31_sorteios num Postgres 17 descartável.
// Uso: PG_BIN=<pasta com postgres/initdb/pg_ctl> PG_DEPS=<pasta com o pacote npm `pg`> node supabase/tests/sorteios/rodar.mjs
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
const nome = "2026-12-31_sorteios.sql";
const pasta = existsSync(join(sup, "migrations-aplicadas", nome)) ? "migrations-aplicadas" : "migrations-pendentes";
const porta = 54998;
const dados = mkdtempSync(join(tmpdir(), "sorteios-pg-"));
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
  create role anon; create role authenticated; create role service_role bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  create table lojas (id uuid primary key default gen_random_uuid());
  create function is_admin_da_loja(p uuid) returns boolean language sql stable as $$ select p::text = current_setting('app.loja', true) $$;
  grant execute on function is_admin_da_loja(uuid) to authenticated;
`);
await q(readFileSync(join(sup, pasta, nome), "utf8"));

let passou = 0; const falhas = [];
const ok = (n, c) => { if (c) { passou++; console.log("  passou  " + n); } else { falhas.push(n); console.log("  FALHOU  " + n); } };
const recusa = async (sql, p = []) => { try { await q(sql, p); return false; } catch { return true; } };
const loja = (await q("insert into lojas default values returning id"))[0].id;
const outra = (await q("insert into lojas default values returning id"))[0].id;
const inserir = `insert into sorteios (loja_id, chave, premio, inicio, fim, regras, participantes, total_chances, numero_sorteado, ganhador_id, ganhador_nome)
  values ($1,$2,'combo','2026-12-01','2026-12-31','{}','[]',$3,$4,gen_random_uuid(),'Ana')`;
const chave = "11111111-1111-1111-1111-111111111111";

await q("set role service_role");
await q(inserir, [loja, chave, 5, 3]);
ok("servidor grava", true);
ok("mesma chave não sorteia duas vezes", await recusa(inserir, [loja, chave, 5, 4]));
ok("número fora das chances é recusado", await recusa(inserir, [loja, "22222222-2222-2222-2222-222222222222", 5, 6]));
await q("reset role");
await q(`set app.loja = '${loja}'`); await q("set role authenticated");
ok("admin lê o da própria loja", (await q("select * from sorteios")).length === 1);
ok("admin não insere", await recusa(inserir, [loja, "33333333-3333-3333-3333-333333333333", 5, 1]));
ok("admin não troca ganhador", await recusa("update sorteios set ganhador_nome='x'"));
ok("admin não apaga", await recusa("delete from sorteios"));
await q("reset role"); await q(`set app.loja = '${outra}'`); await q("set role authenticated");
ok("outra loja não vê", (await q("select * from sorteios")).length === 0);
await q("reset role"); await q("set role anon");
ok("visitante não lê", await recusa("select * from sorteios"));
await q("reset role");
await db.end();
console.log(`\n${passou} passaram, ${falhas.length} falharam`);
process.exit(falhas.length ? 1 : 0);
