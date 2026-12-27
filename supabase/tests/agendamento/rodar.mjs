// Regressão da migration 2027-01-19_agendamento num Postgres 17 descartável (funções de pedido em versão mínima).
// Uso: PG_BIN=... PG_DEPS=... node supabase/tests/agendamento/rodar.mjs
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
const nome = "2027-01-01_cupom_fidelidade.sql";
import { existsSync } from "node:fs";
const pasta = existsSync(join(sup, "migrations-aplicadas", nome)) ? "migrations-aplicadas" : "migrations-pendentes";
const porta = 54997;
const dados = mkdtempSync(join(tmpdir(), "agenda-pg-"));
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
  create table loja_config (loja_id uuid primary key, aberto boolean default true, abertura_automatica boolean default true, horario_funcionamento jsonb, endereco_uf text);
  create table pedidos (id uuid primary key default gen_random_uuid(), loja_id uuid, status text default 'aguardando_pagamento', origem text default 'proprio', origem_dados jsonb, pronto_estimado_em timestamptz);
  -- "aberto na hora" controlado pelo teste: o horário diz até quando a loja abre
  create function horario_aberto(h jsonb, uf text, quando timestamptz) returns boolean language sql stable as $$ select quando >= (h->>'de')::timestamptz and quando < (h->>'ate')::timestamptz $$;
  create function loja_aberta_agora(p_loja_id uuid) returns boolean language sql as 'select true';
  create function _criar_pedido_core(c uuid, l uuid, i jsonb, g text, m text, e jsonb default null, t numeric default 0, d numeric default null) returns uuid language plpgsql as $$
    declare v uuid; begin
      if not loja_aberta_agora(l) then raise exception 'fechada'; end if;
      insert into pedidos (loja_id) values (l) returning id into v; return v; end $$;
  create function criar_pedido_entrega(c uuid, l uuid, i jsonb, g text, m text, e jsonb, t numeric, d numeric) returns uuid language sql as $$ select _criar_pedido_core(c, l, i, g, m, e, t, d) $$;
`);
await q(readFileSync(join(sup, "migrations-aplicadas", "2027-01-19_agendamento.sql"), "utf8"));
let passou = 0; const falhas = [];
const ok = (n, c) => { if (c) { passou++; console.log("  passou  " + n); } else { falhas.push(n); console.log("  FALHOU  " + n); } };
const recusa = async (sql, p = []) => { try { await q(sql, p); return false; } catch { return true; } };
const loja = "11111111-1111-1111-1111-111111111111", cli = "22222222-2222-2222-2222-222222222222";
const daqui = (h) => new Date(Date.now() + h * 3_600_000).toISOString();
// a loja abre daqui a 3 horas
await q("insert into loja_config (loja_id, horario_funcionamento) values ($1, $2)", [loja, { de: daqui(3), ate: daqui(8) }]);
const agendar = (quando, entrega = null) => q("select criar_pedido_agendado($1,$2,'[]','mercado_pago','pix',$3,$4) id", [cli, loja, quando, entrega]);
ok("desligado recusa", await recusa("select criar_pedido_agendado($1,$2,'[]','mercado_pago','pix',$3)", [cli, loja, daqui(4)]));
await q("update loja_config set agendamento_ativo = true");
const quando = daqui(4);
const id = (await agendar(quando))[0].id;
const p = (await q("select * from pedidos where id=$1", [id]))[0];
ok("agenda com a loja fechada agora", !!id && p.origem_dados.agendado_para && new Date(p.origem_dados.agendado_para).getTime() === new Date(quando).getTime());
ok("entrega também", !!(await agendar(quando, { cep: "1" }))[0].id);
ok("pedido comum continua recusado fora do horário", await recusa("select _criar_pedido_core($1,$2,'[]','mercado_pago','pix')", [cli, loja]));
ok("fora do horário da loja recusa", await recusa("select criar_pedido_agendado($1,$2,'[]','mercado_pago','pix',$3)", [cli, loja, daqui(2)]));
ok("cedo demais recusa", await recusa("select criar_pedido_agendado($1,$2,'[]','mercado_pago','pix',$3)", [cli, loja, daqui(0.5)]));
ok("longe demais recusa", await recusa("select criar_pedido_agendado($1,$2,'[]','mercado_pago','pix',$3)", [cli, loja, daqui(80)]));
await q("update loja_config set aberto = false");
ok("loja fechada na chave não agenda", await recusa("select criar_pedido_agendado($1,$2,'[]','mercado_pago','pix',$3)", [cli, loja, quando]));
await q("update loja_config set aberto = true");
await q("update pedidos set status='em_preparo', pronto_estimado_em = now() + interval '20 minutes' where id=$1", [id]);
ok("previsão vira o horário marcado", new Date((await q("select pronto_estimado_em v from pedidos where id=$1", [id]))[0].v).getTime() === new Date(quando).getTime());
const comum = (await q("insert into pedidos (loja_id) values ($1) returning id", [loja]))[0].id;
await q("update pedidos set status='em_preparo', pronto_estimado_em = now() where id=$1", [comum]);
ok("pedido comum não muda", new Date((await q("select pronto_estimado_em v from pedidos where id=$1", [comum]))[0].v) < new Date(Date.now() + 60_000));
await q("set role authenticated");
ok("cliente não chama direto", await recusa("select criar_pedido_agendado($1,$2,'[]','mercado_pago','pix',$3)", [cli, loja, quando]));
await q("reset role");
await db.end();
console.log(`\n${passou} passaram, ${falhas.length} falharam`);
process.exit(falhas.length ? 1 : 0);
