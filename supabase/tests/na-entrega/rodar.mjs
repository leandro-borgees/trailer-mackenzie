// Migration 2027-01-10_pagar_na_entrega num Postgres 17 descartável (só o que ela toca, mais as funções reais de status e entrega).
// Uso: PG_BIN=<pasta com postgres/initdb/pg_ctl> PG_DEPS=<pasta com o pacote npm `pg`> node supabase/tests/na-entrega/rodar.mjs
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
const nome = "2027-01-10_pagar_na_entrega.sql";
const pasta = existsSync(join(sup, "migrations-aplicadas", nome)) ? "migrations-aplicadas" : "migrations-pendentes";
const porta = 54998;
const dados = mkdtempSync(join(tmpdir(), "entrega-pg-"));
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
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
  create table loja_config (loja_id uuid primary key, tempo_preparo_minutos int, entrega_acrescimo_min int);
  create table perfis (id uuid primary key, celular text);
  create table pedidos (id uuid primary key default gen_random_uuid(), cliente_id uuid, status text, valor_total numeric(10,2), pagamento_gateway text, pagamento_metodo text,
    pagamento_referencia text, criado_em timestamptz default now(), atualizado_em timestamptz, loja_id uuid, pronto_estimado_em timestamptz, origem text default 'proprio', origem_pedido_id text,
    origem_codigo text, cliente_nome_externo text, cliente_celular_externo text, origem_dados jsonb, tipo_entrega text default 'retirada', endereco_entrega jsonb, distancia_km numeric,
    taxa_entrega numeric, entrega_status text, entrega_dados jsonb, pronto_em timestamptz, saiu_em timestamptz, concluido_em timestamptz, integracao_id uuid, origem_nome text, canal text,
    estoque_pendente_em timestamptz, cupom_desconto numeric, numero int,
    constraint pedidos_pagamento_metodo_check check (pagamento_metodo in ('pix','debito','credito','dinheiro','fiado','misto')));
  create view vw_pedidos_admin with (security_invoker = true) as select id, cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo, pagamento_referencia, criado_em, atualizado_em, loja_id,
    pronto_estimado_em, origem, origem_pedido_id, origem_codigo, cliente_nome_externo, cliente_celular_externo, origem_dados, tipo_entrega, endereco_entrega, distancia_km, taxa_entrega,
    entrega_status, entrega_dados, pronto_em, saiu_em, concluido_em, integracao_id, origem_nome, canal, cupom_desconto, numero from pedidos;
  create table transacoes (pedido_id uuid primary key, loja_id uuid, cliente_id uuid, valor numeric, gateway text, metodo text, status text, atualizado_em timestamptz);
  create table clientes_loja (loja_id uuid, cliente_id uuid, pedidos int, total_gasto numeric, primeiro_pedido_em timestamptz, ultimo_pedido_em timestamptz, atualizado_em timestamptz, primary key (loja_id, cliente_id));
  create table caixa_sessoes (id uuid primary key default gen_random_uuid(), loja_id uuid, fechado_em timestamptz);
  create table caixa_movimentos (id uuid primary key default gen_random_uuid(), loja_id uuid, sessao_id uuid, tipo text, forma text, valor numeric, pedido_id uuid, motivo text, criado_por uuid);
  create table fiado_lancamentos (loja_id uuid, cliente_id uuid, pedido_id uuid, valor numeric);
  create function is_admin_da_loja(p uuid) returns boolean language sql stable as $$ select p::text = current_setting('app.loja', true) $$;
  create table estoque_movimentos (pedido_id uuid, produto_id uuid, tipo text);
  create table devolucoes (pedido_id uuid, o_que text);
  create function estoque_resolver_cancelamento(a uuid, b uuid, c text) returns void language sql as $$ insert into devolucoes values (a, 'produto ' || c) $$;
  create function insumos_resolver_cancelamento(a uuid, c text) returns void language sql as $$ insert into devolucoes values (a, 'insumo ' || c) $$;
  create function sincroniza_cliente_e_transacao_pedido() returns trigger language plpgsql as $$ begin return new; end $$;
  create trigger trg_sincroniza_cliente_e_transacao after insert or update of status on pedidos for each row execute function sincroniza_cliente_e_transacao_pedido();
`);
// funções reais, do snapshot: status, entrega e o estorno de caixa
const schema = readFileSync(join(sup, "..", "schema-ifood-condominio.sql"), "utf8");
for (const fn of ["atualizar_status_pedido", "atualizar_entrega_pedido", "_balcao_ao_cancelar"]) {
  const achadas = [...schema.matchAll(new RegExp(`create (?:or replace )?function (?:public\\.)?${fn}\\([\\s\\S]*?(\\$[a-z]*\\$)[\\s\\S]*?\\1[^;]*;`, "gi"))];
  if (!achadas.length) throw new Error("não achei " + fn);
  await q(achadas.at(-1)[0]);
}
await q(readFileSync(join(sup, pasta, nome), "utf8"));

let passou = 0; const falhas = [];
const ok = (n, c) => { if (c) { passou++; console.log("  passou  " + n); } else { falhas.push(n); console.log("  FALHOU  " + n); } };
const erro = async (s, p = []) => { try { await q(s, p); return ""; } catch (e) { return e.message; } };
const um = async (s, p = []) => Object.values((await q(s, p))[0] ?? { x: null })[0];
const loja = "aaaaaaaa-0000-4000-8000-000000000001", ana = "11111111-1111-4111-8111-111111111111", bia = "22222222-2222-4222-8222-222222222222";
await q("insert into loja_config (loja_id, tempo_preparo_minutos) values ($1, 30)", [loja]);
await q("insert into perfis values ($1,'(11) 90000-0001'), ($2,'11900000001')", [ana, bia]);
await q(`select set_config('app.loja', '${loja}', false)`);
const formas = new Map();
const novo = async (cli = ana, metodo = "dinheiro", extra = {}) => {
  const id = await um("insert into pedidos (cliente_id, loja_id, status, valor_total, pagamento_gateway, pagamento_metodo, tipo_entrega, endereco_entrega, entrega_status) values ($1,$2,'aguardando_pagamento',50,'mercado_pago','pix',$3,$4,$5) returning id",
    [cli, loja, extra.tipo ?? "retirada", extra.tipo ? "{}" : null, extra.tipo ? "aguardando_despacho" : null]);
  formas.set(id, metodo);
  return id;
};
const confirmar = (id, troco = null) => q("select pedido_confirmar_na_entrega($1,$2,$3)", [id, formas.get(id), troco]);
const falha = (id, troco = null) => erro("select pedido_confirmar_na_entrega($1,$2,$3)", [id, formas.get(id), troco]);
const status = (id, s) => erro("select atualizar_status_pedido($1,$2)", [id, s]);
const receber = (id, f) => erro("select pedido_registrar_recebimento($1,$2)", [id, f]);
const linha = async (id) => (await q("select * from pedidos where id=$1", [id]))[0];
const vendas = () => um("select count(*)::int from transacoes");

const p1 = await novo();
ok("desligado por padrão", (await falha(p1)).includes("forma_indisponivel"));
await q("update loja_config set na_entrega_formas='{dinheiro,vr_alelo,credito_entrega}'");
ok("troco menor que o total é recusado", (await falha(p1, 40)).includes("troco_menor"));
await confirmar(p1, 100);
let p = await linha(p1);
ok("forma e gateway gravados", p.pagamento_gateway === "na_entrega" && p.pagamento_metodo === "dinheiro");
ok("por padrão espera o aceite", p.status === "recebido" && p.recebimento_pendente && p.pronto_estimado_em === null && Number(p.troco_para) === 100);
ok("a receber não vira venda", (await vendas()) === 0 && (await um("select count(*)::int from clientes_loja")) === 0);
ok("não confirma duas vezes", (await falha(p1)).includes("pedido_invalido"));
ok("segundo pedido em aberto do mesmo celular é recusado", (await falha(await novo(bia))).includes("pedido_em_aberto"));
ok("não registra recebimento antes do aceite", (await receber(p1, "dinheiro")).includes("Aceite"));
ok("aceitar usa o avanço de status de sempre", (await status(p1, "em_preparo")) === "" && (await linha(p1)).pronto_estimado_em !== null);
ok("aceito continua fora das vendas", (await vendas()) === 0);
await status(p1, "finalizado");
ok("não conclui sem receber", (await status(p1, "retirado")).includes("Registre o recebimento"));
await q("insert into caixa_sessoes (loja_id) values ($1)", [loja]);
ok("recebe", (await receber(p1, "dinheiro")) === "" && (await linha(p1)).pago_em !== null);
ok("vira venda e entra no caixa uma vez", (await vendas()) === 1 && (await um("select pedidos from clientes_loja")) === 1 && (await um("select sum(valor)::int from caixa_movimentos")) === 50);
await receber(p1, "dinheiro");
ok("repetir o recebimento não duplica", (await um("select count(*)::int from caixa_movimentos")) === 1);
ok("conclui depois de receber", (await status(p1, "retirado")) === "");

await q("update loja_config set na_entrega_aceite=false, na_entrega_valor_max=40");
const p2 = await novo(ana, "vr_alelo");
ok("acima do valor máximo é recusado", (await falha(p2)).includes("valor_acima"));
await q("update loja_config set na_entrega_valor_max=null");
await confirmar(p2, 500);
p = await linha(p2);
ok("sem aceite vai direto para a cozinha, sem troco em vale", p.status === "em_preparo" && p.pronto_estimado_em !== null && p.troco_para === null);
ok("cancelar sem receber não cria venda", (await status(p2, "cancelado")) === "" && (await vendas()) === 1);

await q("update loja_config set na_entrega_aceite=true");
const p3 = await novo(ana, "credito_entrega", { tipo: "entrega" });
await confirmar(p3);
ok("entrega não sai antes do aceite", (await erro("select atualizar_entrega_pedido($1,'a_caminho')", [p3])).includes("Aceite"));
await status(p3, "em_preparo");
ok("sai depois de aceito", (await erro("select atualizar_entrega_pedido($1,'a_caminho')", [p3])) === "");
ok("não marca entregue sem receber", (await erro("select atualizar_entrega_pedido($1,'entregue')", [p3])).includes("Registre o recebimento"));
await receber(p3, "credito_entrega");
ok("entregue depois de receber", (await erro("select atualizar_entrega_pedido($1,'entregue')", [p3])) === "");

await q("update loja_config set na_entrega_aceite=false");
const p4 = await novo();
await confirmar(p4);
await receber(p4, "dinheiro");
await status(p4, "cancelado");
ok("cancelar depois de receber estorna no caixa", (await um("select coalesce(sum(valor),0)::int from caixa_movimentos where pedido_id=$1", [p4])) === 0);
ok("vale não entra no caixa", (await um("select count(*)::int from caixa_movimentos where forma not in ('dinheiro','credito')")) === 0);
ok("outra loja não registra recebimento", await (async () => { const x = await novo(); await confirmar(x); await q("select set_config('app.loja','', false)"); return (await receber(x, "dinheiro")).includes("Acesso negado"); })());

await q(`select set_config('app.loja', '${loja}', false)`);
await q("update pedidos set status='cancelado' where recebimento_pendente and status <> 'cancelado'");
await q("update loja_config set na_entrega_aceite=true");
const antes = await vendas();
const m5 = await novo();
await confirmar(m5);
await status(m5, "em_preparo");
await status(m5, "finalizado");
ok("cliente não apareceu: cancela pronto sem criar venda", (await status(m5, "cancelado")) === "" && (await vendas()) === antes);
const m6 = await novo(ana, "credito_entrega", { tipo: "entrega" });
await confirmar(m6);
await status(m6, "em_preparo");
await erro("select atualizar_entrega_pedido($1,'a_caminho')", [m6]);
await status(m6, "finalizado");
ok("recusa na porta: cancela o que saiu e libera outro pedido", (await status(m6, "cancelado")) === "" && (await vendas()) === antes && (await falha(await novo())) === "");


await q("update pedidos set status='cancelado' where recebimento_pendente");
await q("update loja_config set na_entrega_aceite=true");
const p5 = await novo();
await confirmar(p5);
await q("insert into estoque_movimentos values ($1, $2, 'venda')", [p5, loja]);
await status(p5, "cancelado");
ok("recusar devolve o estoque", (await um("select string_agg(o_que, ', ' order by o_que) from devolucoes where pedido_id=$1", [p5])) === "insumo retorno, produto retorno");

// rollback: só roda sem venda com forma nova
await q("delete from caixa_movimentos");
await q("delete from transacoes");
await q("delete from pedidos where pagamento_gateway = 'na_entrega'");
ok("rollback roda", (await erro(readFileSync(join(sup, "migrations-pendentes", "_rollback_2027-01-10_pagar_na_entrega.sql"), "utf8"))) === "");
console.log(`\n${passou} passaram, ${falhas.length} falharam`);
await db.end();
process.exit(falhas.length ? 1 : 0);
