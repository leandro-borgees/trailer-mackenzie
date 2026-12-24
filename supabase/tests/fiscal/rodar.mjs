// Regressão da migration 2027-01-03_fiscal_nfce num Postgres 17 descartável.
// Uso: PG_BIN=<pasta com postgres/initdb/pg_ctl> PG_DEPS=<pasta com o pacote npm `pg`> node supabase/tests/fiscal/rodar.mjs
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const { PG_BIN, PG_DEPS } = process.env;
if (!PG_BIN || !PG_DEPS) { console.error("Defina PG_BIN e PG_DEPS."); process.exit(2); }
const pg = createRequire(join(PG_DEPS, "package.json"))("pg");
const sup = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const porta = 54987;
const dados = mkdtempSync(join(tmpdir(), "fiscal-pg-"));
execFileSync(join(PG_BIN, "initdb"), ["-D", dados, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C"], { stdio: "ignore" });
execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dados, "-w", "-l", join(dados, "log.txt"), "-o", `-p ${porta} -c fsync=off`, "start"], { stdio: "ignore" });
process.on("exit", () => {
  try { execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dados, "-m", "immediate", "stop"], { stdio: "ignore" }); } catch {}
  try { rmSync(dados, { recursive: true, force: true }); } catch {}
});
const db = new pg.Client({ host: "127.0.0.1", port: porta, user: "postgres", database: "postgres" });
await db.connect();
const q = async (s, p = []) => (await db.query(s, p)).rows;
const M = (n) => { try { return readFileSync(join(sup, "migrations-aplicadas", n), "utf8"); } catch { return readFileSync(join(sup, "migrations-pendentes", n), "utf8"); } };
// como no Supabase: tabela nova nasce liberada para os três papéis
await q(`
  create role anon; create role authenticated; create role service_role bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  create table lojas (id uuid primary key default gen_random_uuid());
  create table pedidos (id uuid primary key default gen_random_uuid(), loja_id uuid);
  create table produtos (id uuid primary key default gen_random_uuid());
  create table loja_fiscal (loja_id uuid primary key);
  create function is_admin_da_loja(p uuid) returns boolean language sql stable as $$ select p::text = current_setting('app.loja', true) $$;
  grant execute on function is_admin_da_loja(uuid) to authenticated;
`);
await q(M("2027-01-03_fiscal_nfce.sql"));

let passou = 0; const falhas = [];
const ok = (n, c) => { if (c) { passou++; console.log("  passou  " + n); } else { falhas.push(n); console.log("  FALHOU  " + n); } };
const recusa = async (sql, p = []) => { try { await q(sql, p); return false; } catch { return true; } };
const nova = async (t) => (await q(`insert into ${t} default values returning id`))[0].id;
const loja = await nova("lojas"), outra = await nova("lojas"), pedido = await nova("pedidos");
const empresa = "insert into fiscal_empresas (loja_id, cnpj) values ($1, '11222333000181')";
const nota = "insert into notas_fiscais (loja_id, pedido_id, ambiente, referencia) values ($1,$2,'homologacao',$3)";

await q("set role service_role");
await q(empresa, [loja]);
ok("mesmo CNPJ não entra em outra loja", await recusa(empresa, [outra]));
await q(nota, [loja, pedido, "r1"]);
ok("segunda nota viva do pedido é barrada", await recusa(nota, [loja, pedido, "r2"]));
await q("update notas_fiscais set status='rejeitada' where referencia='r1'");
ok("rejeitada libera nova tentativa", !(await recusa(nota, [loja, pedido, "r2"])));
ok("referência não se repete", await recusa("update notas_fiscais set referencia='r1' where referencia='r2'"));
await q("reset role"); await q(`set app.loja = '${loja}'`); await q("set role authenticated");
ok("admin lê as notas da loja", (await q("select * from notas_fiscais")).length === 2);
ok("admin não lê tokens nem CSC", await recusa("select * from fiscal_empresas"));
ok("admin não grava empresa", await recusa("update fiscal_empresas set focus_empresa_id='x'"));
ok("admin não grava nota", await recusa("update notas_fiscais set status='autorizada'"));
ok("admin não apaga nota", await recusa("delete from notas_fiscais"));
await q("reset role"); await q(`set app.loja = '${outra}'`); await q("set role authenticated");
ok("outra loja não vê", (await q("select * from notas_fiscais")).length === 0);
await q("reset role"); await q("set role anon");
ok("visitante não lê", await recusa("select * from notas_fiscais"));
await q("reset role");
ok("pedido com nota não é apagado", await recusa("delete from pedidos where id=$1", [pedido]));
ok("desfaz", !(await recusa(M("_rollback_2027-01-03_fiscal_nfce.sql"))));

console.log(`\n${passou} passaram, ${falhas.length} falharam`);
await db.end();
process.exitCode = falhas.length ? 1 : 0;
