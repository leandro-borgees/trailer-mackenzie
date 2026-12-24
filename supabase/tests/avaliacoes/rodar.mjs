// Regressão da migration 2026-12-31_avaliacoes num Postgres 17 descartável.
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
const nome = "2026-12-31_avaliacoes.sql";
const pasta = existsSync(join(sup, "migrations-aplicadas", nome)) ? "migrations-aplicadas" : "migrations-pendentes";
const porta = 54997;
const dados = mkdtempSync(join(tmpdir(), "avaliacoes-pg-"));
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
  create schema auth; grant usage on schema auth to anon, authenticated;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
  create table lojas (id uuid primary key default gen_random_uuid());
  create table perfis (id uuid primary key, nome text);
  create table pedidos (id uuid primary key default gen_random_uuid(), loja_id uuid, cliente_id uuid, status text);
  create function is_admin_da_loja(p uuid) returns boolean language sql stable as $$ select p::text = current_setting('app.loja', true) $$;
`);
await q(readFileSync(join(sup, pasta, nome), "utf8"));

let passou = 0; const falhas = [];
const ok = (n, c) => { if (c) { passou++; console.log("  passou  " + n); } else { falhas.push(n); console.log("  FALHOU  " + n); } };
const recusa = async (sql, p = []) => { try { await q(sql, p); return false; } catch { return true; } };
const ana = "11111111-1111-1111-1111-111111111111", bia = "22222222-2222-2222-2222-222222222222";
const loja = (await q("insert into lojas default values returning id"))[0].id;
const outra = (await q("insert into lojas default values returning id"))[0].id;
await q("insert into perfis values ($1,'Ana Paula'),($2,'Bia')", [ana, bia]);
const pedido = async (cli, status) => (await q("insert into pedidos (loja_id, cliente_id, status) values ($1,$2,$3) returning id", [loja, cli, status]))[0].id;
const feito = await pedido(ana, "retirado"), preparo = await pedido(ana, "em_preparo"), daBia = await pedido(bia, "retirado"), externo = await pedido(null, "retirado");
const como = async (papel, uid = "", adm = "") => { await q("reset role"); await q(`set app.uid = '${uid}'`); await q(`set app.loja = '${adm}'`); await q(`set role ${papel}`); };
const avaliar = "select avaliar_pedido($1,$2,$3)";

await como("authenticated", ana);
await q(avaliar, [feito, 5, "  Muito bom  "]);
ok("dono avalia pedido retirado", (await q("select comentario from avaliacoes"))[0].comentario === "Muito bom");
await q(avaliar, [feito, 1, "mudei"]);
ok("segunda avaliação não troca a primeira", (await q("select nota from avaliacoes"))[0].nota === 5);
ok("pedido em preparo recusado", await recusa(avaliar, [preparo, 5, null]));
ok("pedido de outro cliente recusado", await recusa(avaliar, [daBia, 5, null]));
ok("pedido sem cliente recusado", await recusa(avaliar, [externo, 5, null]));
ok("nota 6 recusada", await recusa(avaliar, [feito, 6, null]));
ok("cliente não insere direto", await recusa("insert into avaliacoes (loja_id,pedido_id,cliente_id,nota) values ($1,$2,$3,5)", [loja, preparo, ana]));
ok("cliente não oculta", await recusa("select avaliacao_ocultar((select id from avaliacoes limit 1), true)"));
await como("authenticated", bia);
ok("outro cliente não lê a linha", (await q("select * from avaliacoes")).length === 0);
await q(avaliar, [daBia, 2, "texto ofensivo"]);
await como("authenticated", "", loja);
ok("admin lê as da loja", (await q("select * from avaliacoes")).length === 2);
await q("select avaliacao_ocultar(id, true) from avaliacoes where nota = 2");
await como("authenticated", "", outra);
ok("outra loja não lê", (await q("select * from avaliacoes")).length === 0);
await como("anon");
ok("visitante não lê a tabela", await recusa("select * from avaliacoes"));
ok("visitante não avalia", await recusa(avaliar, [feito, 5, null]));
const v = (await q("select avaliacoes_publicas($1) v", [loja]))[0].v;
ok("média conta a oculta", v.total === 2 && Number(v.media) === 3.5);
ok("texto oculto não sai", v.itens.find((i) => i.nota === 2).comentario === null);
ok("só primeiro nome e sem ids", v.itens.find((i) => i.nota === 5).nome === "Ana" && Object.keys(v.itens[0]).sort().join() === "comentario,criado_em,nome,nota");
await q("reset role");
await db.end();
console.log(`\n${passou} passaram, ${falhas.length} falharam`);
process.exit(falhas.length ? 1 : 0);
