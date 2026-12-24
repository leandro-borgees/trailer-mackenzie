// Cupom com código (2027-01-06), por cima do cupom de fidelidade, num Postgres 17 descartável.
// Uso: PG_BIN=<pasta com postgres/initdb/pg_ctl> PG_DEPS=<pasta com o pacote npm `pg`> node supabase/tests/cliente/cupom-codigo.mjs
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
const dados = mkdtempSync(join(tmpdir(), "cupom-cod-pg-"));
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
  create schema auth; grant usage on schema auth to anon, authenticated, service_role;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
  create table lojas (id uuid primary key default gen_random_uuid());
  create table pedidos (id uuid primary key default gen_random_uuid(), cliente_id uuid, status text, valor_total numeric(10,2), pagamento_gateway text, pagamento_metodo text,
    pagamento_referencia text, criado_em timestamptz default now(), atualizado_em timestamptz, loja_id uuid, pronto_estimado_em timestamptz, origem text, origem_pedido_id text,
    origem_codigo text, cliente_nome_externo text, cliente_celular_externo text, origem_dados jsonb, tipo_entrega text, endereco_entrega jsonb, distancia_km numeric,
    taxa_entrega numeric, entrega_status text, entrega_dados jsonb, pronto_em timestamptz, saiu_em timestamptz, concluido_em timestamptz, integracao_id uuid, origem_nome text, canal text, estoque_pendente_em timestamptz);
  create table pedido_itens (pedido_id uuid, quantidade int, preco_no_momento numeric(10,2), preco_original numeric(10,2));
  create function is_admin_da_loja(p uuid) returns boolean language sql stable as $$ select p::text = current_setting('app.loja', true) $$;
`);
await q(readFileSync(join(sup, pasta, nome), "utf8"));

const novaPasta = existsSync(join(sup, "migrations-aplicadas", "2027-01-06_cupom_codigo.sql")) ? "migrations-aplicadas" : "migrations-pendentes";
const ler = (n) => readFileSync(join(sup, novaPasta, n), "utf8");
await q(ler("2027-01-06_cupom_codigo.sql"));

let passou = 0; const falhas = [];
const ok = (n, c) => { if (c) { passou++; console.log("  passou  " + n); } else { falhas.push(n); console.log("  FALHOU  " + n); } };
const recusa = async (sql, p = []) => { try { await q(sql, p); return false; } catch { return true; } };
const ana = "11111111-1111-1111-1111-111111111111", bia = "22222222-2222-2222-2222-222222222222", caio = "33333333-3333-3333-3333-333333333333";
const loja = (await q("insert into lojas default values returning id"))[0].id;
const outra = (await q("insert into lojas default values returning id"))[0].id;
const codigo = async (nomeCod, extra = {}) => {
  const c = { loja_id: loja, tipo: "valor", valor: 10, minimo_produtos: 0, limite_total: null, limite_por_cliente: 1, ativo: true, expira_em: "2099-01-01", ...extra, codigo: nomeCod };
  const k = Object.keys(c);
  return (await q(`insert into cupom_codigos (${k}) values (${k.map((_, i) => "$" + (i + 1))}) returning id`, Object.values(c)))[0].id;
};
const novo = async (cli = ana, total = 50, itens = [[1, 50, 50]], l = loja) => {
  const id = (await q("insert into pedidos (loja_id, cliente_id, status, valor_total, pagamento_metodo) values ($1,$2,'aguardando_pagamento',$3,'pix') returning id", [l, cli, total]))[0].id;
  for (const [qt, preco, cheio] of itens) await q("insert into pedido_itens values ($1,$2,$3,$4)", [id, qt, preco, cheio]);
  return id;
};
const aplicar = async (p, c) => Number((await q("select cupom_codigo_aplicar($1,$2) v", [p, c]))[0].v);
const consultar = async (c, cli = ana, l = loja) => (await q("select cupom_codigo_consultar($1,$2,$3) v", [l, c, cli]))[0].v;
const total = async (id) => Number((await q("select valor_total from pedidos where id=$1", [id]))[0].valor_total);
const pagar = (id) => q("update pedidos set status='em_preparo' where id=$1", [id]);

await codigo("DEZ");
const p1 = await novo();
ok("aplica valor fixo, sem diferença de caixa no código", (await aplicar(p1, " dez ")) === 10 && (await total(p1)) === 40);
ok("um cupom por pedido", (await aplicar(p1, "DEZ")) === 0 && (await total(p1)) === 40);
ok("por cliente: pagamento aberto segura o uso", (await aplicar(await novo(), "DEZ")) === 0 && /já usou/.test((await consultar("DEZ")).erro));
ok("outro cliente usa", (await aplicar(await novo(bia), "DEZ")) === 10);
await q("select cupom_soltar($1)", [p1]);
ok("soltar devolve o total e o uso", (await total(p1)) === 50 && (await consultar("DEZ")).erro === undefined);
const p2 = await novo(); await aplicar(p2, "DEZ"); await q("delete from pedidos where id=$1", [p2]);
ok("apagar o pedido devolve o uso", (await consultar("DEZ")).erro === undefined);
const p3 = await novo(); await aplicar(p3, "DEZ"); await q("update pedidos set status='cancelado' where id=$1", [p3]);
ok("cancelado devolve o uso", (await consultar("DEZ")).erro === undefined);
const p4 = await novo(); await aplicar(p4, "DEZ"); await q("update pedidos set criado_em = now() - interval '2 hours' where id=$1", [p4]);
const p5 = await novo();
ok("Pix abandonado libera e o antigo volta ao valor cheio", (await aplicar(p5, "DEZ")) === 10 && (await total(p4)) === 50);
await pagar(p5);
ok("pago: não usa de novo", (await aplicar(await novo(), "DEZ")) === 0);

await codigo("PCT", { tipo: "percentual", valor: 15, limite_por_cliente: 9 });
const misto = await novo(caio, 100, [[1, 33.33, 33.33], [2, 30, 40]]);
ok("percentual só nos itens a preço cheio, em centavos", (await aplicar(misto, "PCT")) === 5 && (await total(misto)) === 95);
await codigo("MIN", { minimo_produtos: 60 });
ok("abaixo do mínimo: não aplica", (await aplicar(await novo(caio), "MIN")) === 0);
await codigo("ALTO", { valor: 500, limite_por_cliente: 9 });
const tudo = await novo(caio);
ok("sobra ao menos R$ 1", (await aplicar(tudo, "ALTO")) === 49 && (await total(tudo)) === 1);
await codigo("VENCIDO", { expira_em: "2000-01-01" });
await codigo("PARADO", { ativo: false });
await codigo("DELA", { loja_id: outra });
ok("vencido não vale", (await aplicar(await novo(caio), "VENCIDO")) === 0 && /venceu/.test((await consultar("VENCIDO")).erro));
ok("inativo não vale", (await aplicar(await novo(caio), "PARADO")) === 0);
ok("código de outra loja não vale", (await aplicar(await novo(caio), "DELA")) === 0 && /não encontrado/.test((await consultar("DELA")).erro));

// limite total: duas conexões disputando o último uso
await codigo("ULTIMO", { limite_total: 1 });
const x = await novo(ana), y = await novo(bia);
const db2 = new pg.Client({ host: "127.0.0.1", port: porta, user: "postgres", database: "postgres" });
await db2.connect();
await q("begin");
const um = await aplicar(x, "ULTIMO");
const dois = db2.query("select cupom_codigo_aplicar($1,'ULTIMO') v", [y]);
await new Promise((r) => setTimeout(r, 300));
await q("commit");
ok("concorrência: só um leva o último uso", um === 10 && Number((await dois).rows[0].v) === 0 && (await total(y)) === 50);
await db2.end();
ok("esgotado", /esgotou/.test((await consultar("ULTIMO", caio)).erro));

// convivência com o cupom de fidelidade
const fid = (await q("insert into cupons (loja_id, cliente_id, valor, expira_em) values ($1,$2,25,'2099-01-01') returning id", [loja, caio]))[0].id;
const comFid = await novo(caio);
await q("select cupom_aplicar($1,$2)", [comFid, fid]);
ok("não soma com o de fidelidade", (await aplicar(comFid, "PCT")) === 0 && (await total(comFid)) === 25);
const comCod = await novo(caio);
await aplicar(comCod, "PCT"); await q("update cupons set pedido_id = null");
ok("fidelidade não soma com o código", Number((await q("select cupom_aplicar($1,$2) v", [comCod, fid]))[0].v) === 0);

const como = async (papel, uid = "", l = "") => { await q("reset role"); await q(`set app.uid = '${uid}'`); await q(`set app.loja = '${l}'`); await q(`set role ${papel}`); };
await como("authenticated", ana);
ok("cliente não lê os códigos", (await q("select * from cupom_codigos")).length === 0 && (await q("select * from cupom_codigo_usos")).length === 0);
ok("cliente não cria código", await recusa("insert into cupom_codigos (loja_id, codigo, tipo, valor, expira_em) values ($1,'HACK','valor',500,'2099-01-01')", [loja]));
ok("cliente não aplica nem consulta direto", await recusa("select cupom_codigo_aplicar($1,'PCT')", [tudo]) && await recusa("select cupom_codigo_consultar($1,'PCT',$2)", [loja, ana]));
await como("authenticated", ana, loja);
ok("lojista cria e vê os da loja", !(await recusa("insert into cupom_codigos (loja_id, codigo, tipo, valor, expira_em) values ($1,'NOVO','percentual',10,'2099-01-01')", [loja])) && (await q("select * from cupom_codigos where loja_id=$1", [outra])).length === 0);
ok("lojista não cria na outra loja", await recusa("insert into cupom_codigos (loja_id, codigo, tipo, valor, expira_em) values ($1,'NOVO','valor',10,'2099-01-01')", [outra]));
ok("lojista não apaga", await recusa("delete from cupom_codigos"));
ok("percentual acima de 90 é recusado", await recusa("insert into cupom_codigos (loja_id, codigo, tipo, valor, expira_em) values ($1,'DEMAIS','percentual',100,'2099-01-01')", [loja]));
await como("anon");
ok("visitante não lê", await recusa("select * from cupom_codigos"));
await q("reset role");
await q(ler("_rollback_2027-01-06_cupom_codigo.sql"));
ok("rollback remove tudo", (await q("select count(*)::int n from pg_proc where proname like '%cupom_codigo%'"))[0].n === 0 && await recusa("select * from cupom_codigos"));
await q(ler("2027-01-06_cupom_codigo.sql"));
ok("reaplica depois do rollback", (await q("select count(*)::int n from cupom_codigos"))[0].n === 0);
await db.end();
console.log(`\n${passou} passaram, ${falhas.length} falharam`);
process.exit(falhas.length ? 1 : 0);
