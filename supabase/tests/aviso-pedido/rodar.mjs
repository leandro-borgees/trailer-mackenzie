// Migrations do aviso de pedido novo (2027-01-12 e 13) num Postgres 17 descartável.
// Uso: PG_BIN=<pasta com postgres/initdb/pg_ctl> PG_DEPS=<pasta com o pacote npm `pg`> node supabase/tests/aviso-pedido/rodar.mjs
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
const sql = (nome) => {
  const pasta = existsSync(join(sup, "migrations-aplicadas", nome.replace("_rollback_", ""))) ? "migrations-aplicadas" : "migrations-pendentes";
  return readFileSync(join(sup, pasta, nome), "utf8");
};
const porta = 54981;
const dados = mkdtempSync(join(tmpdir(), "aviso-pg-"));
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
  create role anon; create role authenticated; create role service_role;
  grant usage on schema public to anon, authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  create table lojas (id uuid primary key default gen_random_uuid(), slug text);
  create table perfis (id uuid primary key default gen_random_uuid(), is_super_admin boolean not null default false);
  create table loja_admins (loja_id uuid references lojas, perfil_id uuid references perfis, primary key (loja_id, perfil_id));
  create table loja_config (loja_id uuid primary key, tempo_preparo_minutos int, entrega_acrescimo_min int);
  create table pedidos (id uuid primary key default gen_random_uuid(), loja_id uuid, status text not null, origem text not null default 'proprio',
    estoque_pendente_em timestamptz, tipo_entrega text, pronto_estimado_em timestamptz, atualizado_em timestamptz);
  create table eventos_saude (id serial, tipo text constraint eventos_saude_tipo_check
    check (tipo in ('cobranca','webhook_pagamento','ifood_polling','99food_webhook','ifood_shipping')));
  create function is_admin_da_loja(p_loja_id uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
    select coalesce((select is_super_admin from perfis where id = auth.uid()), false)
      or exists (select 1 from loja_admins where loja_id = p_loja_id and perfil_id = auth.uid()) $$;
  create function _estoque_falta(uuid, uuid) returns boolean language sql as $$ select false $$;
  create schema vault;
  create table vault.decrypted_secrets (name text primary key, decrypted_secret text);
  create schema net;
  create table net.chamadas (id serial, url text, headers jsonb, body jsonb);
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
    returns bigint language plpgsql as $$ begin
      if current_setting('app.net_falha', true) = '1' then raise exception 'sem rede'; end if;
      insert into net.chamadas (url, headers, body) values (url, headers, body);
      return 1;
    end $$;
  insert into vault.decrypted_secrets values ('cron_secret_ifood', 'segredo-x');
`);
// a liberação de estoque é a função real de produção
const estoque = readFileSync(join(sup, "migrations-aplicadas", "2026-12-17_estoque.sql"), "utf8");
await q(estoque.match(/create function estoque_liberar_pedido_pago[\s\S]*?\n\$\$;/)[0]);
await q(sql("2027-01-12_push_painel.sql"));
await q(sql("2027-01-13_aviso_pedido_novo.sql"));

let passou = 0; const falhas = [];
const ok = (n, c) => { if (c) { passou++; console.log("  passou  " + n); } else { falhas.push(n); console.log("  FALHOU  " + n); } };
const recusa = async (fn) => { try { await fn(); return false; } catch { return true; } };

const loja = (await q("insert into lojas (slug) values ('a') returning id"))[0].id;
const outra = (await q("insert into lojas (slug) values ('b') returning id"))[0].id;
const perfil = async (sup_ = false) => (await q("insert into perfis (is_super_admin) values ($1) returning id", [sup_]))[0].id;
const dona = await perfil(); const cliente = await perfil(); const chefe = await perfil(true);
await q("insert into loja_admins values ($1,$2)", [loja, dona]);

const chamadas = async () => q("select url, headers, body from net.chamadas order by id");
/** roda `fn` e devolve o que ele disparou */
const disparos = async (fn) => { await q("truncate net.chamadas"); await fn(); return chamadas(); };
const inserir = async (status, origem = "proprio") =>
  (await q("insert into pedidos (loja_id, status, origem) values ($1,$2,$3) returning id", [loja, status, origem]))[0].id;
const mudar = (id, campos) => q(`update pedidos set ${campos} where id = $1`, [id]);

let id;
let d = await disparos(async () => { id = await inserir("em_preparo", "ifood"); });
ok("iFood avisa uma vez", d.length === 1);
ok("URL exata", d[0]?.url === "https://teifood.com.br/api/push/pedido-novo");
ok("leva o segredo", d[0]?.headers?.Authorization === "Bearer segredo-x");
ok("corpo só com id e motivo", JSON.stringify(Object.keys(d[0]?.body ?? {}).sort()) === '["motivo","pedido_id"]' && d[0].body.pedido_id === id && d[0].body.motivo === "novo");
ok("99Food em recebido avisa", (await disparos(() => inserir("recebido", "99food"))).length === 1);
ok("site aguardando pagamento não avisa", (await disparos(async () => { id = await inserir("aguardando_pagamento"); })).length === 0);
ok("pagou: avisa", (await disparos(() => mudar(id, "status = 'em_preparo'"))).length === 1);
ok("reenvio do webhook não repete", (await disparos(() => mudar(id, "status = 'em_preparo'"))).length === 0);
id = await inserir("aguardando_pagamento");
ok("na entrega com aceite avisa", (await disparos(() => mudar(id, "status = 'recebido'"))).length === 1);
ok("aceitar não avisa de novo", (await disparos(() => mudar(id, "status = 'em_preparo'"))).length === 0);
ok("balcão não avisa", (await disparos(() => inserir("em_preparo", "balcao"))).length === 0);
ok("iFood que chega cancelado não avisa", (await disparos(() => inserir("cancelado", "ifood"))).length === 0);
ok("iFood que chega retirado não avisa", (await disparos(() => inserir("retirado", "ifood"))).length === 0);
id = await inserir("aguardando_pagamento");
d = await disparos(() => mudar(id, "estoque_pendente_em = now()"));
ok("pago sem estoque avisa", d.length === 1 && d[0].body.motivo === "sem_estoque");
await q("select set_config('app.uid', $1, false)", [dona]);
ok("liberar o estoque não avisa de novo", (await disparos(() => q("select estoque_liberar_pedido_pago($1)", [id]))).length === 0);
ok("liberou mesmo", (await q("select status from pedidos where id = $1", [id]))[0].status === "em_preparo");

await q("select set_config('app.net_falha', '1', false)");
ok("falha do envio não derruba o pedido", !(await recusa(() => inserir("em_preparo", "ifood"))));
await q("select set_config('app.net_falha', '', false)");
await q("delete from vault.decrypted_secrets");
ok("sem segredo: grava e não chama", (await disparos(() => inserir("em_preparo", "ifood"))).length === 0);

ok("eventos_saude aceita push_pedido", !(await recusa(() => q("insert into eventos_saude (tipo) values ('push_pedido')"))));
ok("função do gatilho sem execute pro cliente",
  !(await q("select has_function_privilege('authenticated', '_avisar_pedido_novo()', 'execute') v"))[0].v);

/** roda como usuário logado */
const como = async (uid, s, p = []) => {
  await q("select set_config('app.uid', $1, false)", [uid]);
  await q("set role authenticated");
  try { return await q(s, p); } finally { await q("reset role"); }
};
const inscrever = (uid, lojaId, userId = uid) => como(uid,
  "insert into push_inscricoes_painel (loja_id, user_id, endpoint, p256dh, auth) values ($1,$2,'e1','p','a')", [lojaId, userId]);
ok("admin liga o aviso", !(await recusa(() => inscrever(dona, loja))));
ok("super admin liga o aviso", !(await recusa(() => inscrever(chefe, loja))));
ok("cliente não liga", await recusa(() => inscrever(cliente, loja)));
ok("admin não liga em outra loja", await recusa(() => inscrever(dona, outra)));
ok("ninguém inscreve no nome de outro", await recusa(() => inscrever(dona, loja, chefe)));
ok("só vê a própria", (await como(dona, "select user_id from push_inscricoes_painel")).length === 1);
await q("delete from loja_admins where perfil_id = $1", [dona]);
ok("quem saiu da loja ainda apaga a própria", (await como(dona, "delete from push_inscricoes_painel returning id")).length === 1);
ok("anon sem acesso", !(await q("select has_table_privilege('anon', 'push_inscricoes_painel', 'select') v"))[0].v);

ok("rollback do gatilho", !(await recusa(() => q(sql("_rollback_2027-01-13_aviso_pedido_novo.sql")))));
ok("rollback da tabela", !(await recusa(() => q(sql("_rollback_2027-01-12_push_painel.sql")))));

console.log(`\n${passou} passaram, ${falhas.length} falharam`);
await db.end();
process.exit(falhas.length ? 1 : 0);
