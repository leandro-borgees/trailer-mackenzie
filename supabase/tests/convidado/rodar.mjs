// Migration 2027-01-09_pedido_sem_conta num Postgres 17 descartável.
// Uso: PG_BIN=<pasta com postgres/initdb/pg_ctl> PG_DEPS=<pasta com o pacote npm `pg`> node supabase/tests/convidado/rodar.mjs
import { readFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const { PG_BIN, PG_DEPS } = process.env;
if (!PG_BIN || !PG_DEPS) { console.error("Defina PG_BIN e PG_DEPS."); process.exit(2); }
const pg = createRequire(join(PG_DEPS, "package.json"))("pg");
const sup = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const nome = "2027-01-09_pedido_sem_conta.sql";
const pasta = existsSync(join(sup, "migrations-aplicadas", nome)) ? "migrations-aplicadas" : "migrations-pendentes";
const porta = 54997;
const dados = mkdtempSync(join(tmpdir(), "convidado-pg-"));
execFileSync(join(PG_BIN, "initdb"), ["-D", dados, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C"], { stdio: "ignore" });
execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dados, "-w", "-l", join(dados, "log.txt"), "-o", `-p ${porta} -c fsync=off`, "start"], { stdio: "ignore" });
process.on("exit", () => {
  try { execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dados, "-m", "immediate", "stop"], { stdio: "ignore" }); } catch {}
  try { rmSync(dados, { recursive: true, force: true }); } catch {}
});
const db = new pg.Client({ host: "127.0.0.1", port: porta, user: "postgres", database: "postgres" });
await db.connect();
const q = async (s, p = []) => (await db.query(s, p)).rows;
// só o que a migration toca, como está em produção
await q(`
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb, is_anonymous boolean not null default false);
  create table perfis (id uuid primary key references auth.users(id) on delete cascade, nome text not null, sobrenome text not null, celular text not null constraint perfis_celular_key unique);
  create function handle_new_user() returns trigger language plpgsql security definer as $$ begin return new; end $$;
  create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();
  create function buscar_email_login(p_identificador text) returns text language sql as $$ select null::text $$;
`);
await q(readFileSync(join(sup, pasta, nome), "utf8"));

let passou = 0; const falhas = [];
const ok = (n, c) => { if (c) { passou++; console.log("  passou  " + n); } else { falhas.push(n); console.log("  FALHOU  " + n); } };
const recusa = async (fn) => { try { await fn(); return false; } catch { return true; } };
const novo = async (email, celular, anonimo) =>
  (await q("insert into auth.users (email, raw_user_meta_data, is_anonymous) values ($1,$2,$3) returning id",
    [email, { nome: "Ana", sobrenome: "", celular }, anonimo]))[0].id;
const login = async (c) => (await q("select buscar_email_login($1) v", [c]))[0].v;
const convidado = async (id) => (await q("select convidado from perfis where id=$1", [id]))[0].convidado;

const g1 = await novo(null, "(11) 99999-0000", true);
ok("convidado nasce marcado", await convidado(g1));
ok("login por celular ignora convidado", (await login("11999990000")) === null);
ok("outro convidado repete o número", !(await recusa(() => novo(null, "(11) 99999-0000", true))));
const conta = await novo("dona@x.com", "(11) 99999-0000", false);
ok("conta se cadastra com número que convidado já usou", !(await convidado(conta)));
ok("login por celular acha a conta", (await login("11999990000")) === "dona@x.com");
ok("convidado usa o número de uma conta", !(await recusa(() => novo(null, "(11) 99999-0000", true))));
ok("duas contas com o mesmo número continuam recusadas", await recusa(() => novo("outra@x.com", "(11) 99999-0000", false)));
ok("rollback falha alto quando há número repetido", await recusa(() => q(readFileSync(join(sup, pasta, "_rollback_" + nome), "utf8"))));

console.log(`\n${passou} passaram, ${falhas.length} falharam`);
await db.end();
process.exit(falhas.length ? 1 : 0);
