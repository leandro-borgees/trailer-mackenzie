// Migration do OAuth do Mercado Pago num Postgres 17 descartável. Mesmas variáveis de ../estoque (ver o README de lá).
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
const pendentes = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "migrations-aplicadas");
const porta = 54995;
const dados = mkdtempSync(join(tmpdir(), "mp-pg-"));
execFileSync(join(PG_BIN, "initdb"), ["-D", dados, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C"], { stdio: "ignore" });
execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dados, "-w", "-l", join(dados, "log.txt"), "-o", `-p ${porta} -c fsync=off`, "start"], { stdio: "ignore" });
process.on("exit", () => {
  try { execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dados, "-m", "immediate", "stop"], { stdio: "ignore" }); } catch {}
  try { rmSync(dados, { recursive: true, force: true }); } catch {}
});
const db = new pg.Client({ host: "127.0.0.1", port: porta, user: "postgres", database: "postgres" });
await db.connect();
const um = async (sql, p = []) => Object.values((await db.query(sql, p)).rows[0] ?? { x: undefined })[0];

let passou = 0;
let falhou = 0;
const ok = (nome, cond, obtido = "") => {
  if (cond) passou++;
  else falhou++;
  console.log(`  ${cond ? "passou " : "FALHOU "} ${nome}${cond ? "" : "  -> " + JSON.stringify(obtido)}`);
};

const L = "00000000-0000-4000-8000-000000000001";
const U = "00000000-0000-4000-8000-000000000002";
const T1 = "00000000-0000-4000-8000-000000000003";
const T2 = "00000000-0000-4000-8000-000000000004";
await db.query(`
  create role anon; create role authenticated; create role service_role bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  create table lojas (id uuid primary key);
  create table loja_config (loja_id uuid primary key, mercadopago_public_key text);
  create table configuracoes_pagamento_secretas (loja_id uuid primary key, mercadopago_access_token text);
  create table perfis_mercadopago_clientes (perfil_id uuid, loja_id uuid, mercadopago_customer_id text);
  insert into lojas values ('${L}');
  insert into loja_config values ('${L}', 'PK_MANUAL');
  insert into configuracoes_pagamento_secretas values ('${L}', 'TOKEN_MANUAL');
  insert into perfis_mercadopago_clientes values ('${U}', '${L}', 'cus_antigo');
`);
await db.query(readFileSync(join(pendentes, "2026-12-22_mercadopago_oauth.sql"), "utf8"));

const chave = () => um("select mercadopago_public_key from loja_config");
const conectar = (pk, refresh) =>
  db.query("select mercadopago_conectar($1,'77','a@b.c','acc',$2,$3, now() + interval '180 days')", [L, refresh, pk]);
const desconectar = () => db.query("select mercadopago_desconectar($1)", [L]);

await conectar("PK_OAUTH", "r1");
ok("conectar troca a public key", (await chave()) === "PK_OAUTH");
ok("conectar limpa os clientes da conta antiga", (await um("select count(*)::int from perfis_mercadopago_clientes")) === 0);
await conectar("PK_OAUTH2", "r2");
await desconectar();
ok("reconectar e desconectar volta a public key original", (await chave()) === "PK_MANUAL", await chave());

await conectar("PK_OAUTH", "r1");
await db.query("update configuracoes_pagamento_secretas set mercadopago_access_token = 'OUTRO'");
await desconectar();
ok("token colado mudou: fica sem pagamento", (await chave()) === null, await chave());

await conectar("PK_OAUTH", "r1");
ok("trava: primeiro leva o refresh", (await um("select mercadopago_reservar_renovacao($1,$2)", [L, T1])) === "r1");
ok("trava: segundo fica de fora", (await um("select mercadopago_reservar_renovacao($1,$2)", [L, T2])) === null);
const gravar = (trava, antigo) =>
  um("select mercadopago_gravar_renovacao($1,$2,$3,'acc2','r9', now() + interval '180 days')", [L, trava, antigo]);
ok("outra trava não grava", (await gravar(T2, "r1")) === false);
ok("dono da trava grava o par", (await gravar(T1, "r1")) === true);
ok("par gravado", (await um("select access_token || refresh_token from mercadopago_conexoes")) === "acc2r9");
await db.query("select mercadopago_reservar_renovacao($1,$2)", [L, T1]);
await conectar("PK_OAUTH", "novo");
ok("reconexão no meio não é sobrescrita", (await gravar(T1, "r9")) === false);

for (const papel of ["anon", "authenticated"]) {
  await db.query(`set role ${papel}`);
  for (const [nome, sql] of [["tabela", "select * from mercadopago_conexoes"], ["rpc", `select mercadopago_desconectar('${L}')`]]) {
    const erro = await db.query(sql).then(() => null, (e) => e.code);
    ok(`${papel} não acessa ${nome}`, erro === "42501", erro);
  }
  await db.query("reset role");
}

await db.query(readFileSync(join(pendentes, "_rollback_2026-12-22_mercadopago_oauth.sql"), "utf8"));
ok("rollback remove a tabela", (await um("select to_regclass('public.mercadopago_conexoes')")) === null);
ok("rollback não deixa par misturado", (await chave()) === null, await chave());

await db.end();
console.log(`\n${passou} passaram, ${falhou} falharam`);
process.exit(falhou ? 1 : 0);
