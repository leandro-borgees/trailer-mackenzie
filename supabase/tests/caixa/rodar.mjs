// Caixa, venda de balcão e fiado (migration 2027-01-02) num Postgres 17 descartável. Mesmas variáveis e fixture de ../estoque (ver o README de lá).
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const { PG_BIN, PG_DEPS } = process.env;
if (!PG_BIN || !PG_DEPS) {
  console.error("Defina PG_BIN (pasta com postgres/initdb/pg_ctl) e PG_DEPS (pasta onde o pacote npm `pg` está instalado).");
  process.exit(2);
}
const pg = createRequire(join(PG_DEPS, "package.json"))("pg");
const aqui = dirname(fileURLToPath(import.meta.url));
const dir = join(aqui, "..", "estoque", "fixture");
const repo = join(aqui, "..", "..", "..");
const ler = (p) => readFileSync(p, "utf8");

const porta = 54997;
const dados = mkdtempSync(join(tmpdir(), "caixa-pg-"));
execFileSync(join(PG_BIN, "initdb"), ["-D", dados, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C"], { stdio: "ignore" });
execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dados, "-w", "-l", join(dados, "log.txt"), "-o", `-p ${porta} -c max_connections=60 -c deadlock_timeout=50ms -c fsync=off`, "start"], { stdio: "ignore" });
process.on("exit", () => {
  try { execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dados, "-m", "immediate", "stop"], { stdio: "ignore" }); } catch {}
  try { rmSync(dados, { recursive: true, force: true }); } catch {}
});
const conectar = async () => {
  const c = new pg.Client({ host: "127.0.0.1", port: porta, user: "postgres", database: "postgres" });
  await c.connect();
  await c.query("set statement_timeout = '15s'");
  return c;
};
const principal = await conectar();
const db = {
  query: (sql, p = []) => principal.query(sql, p),
  exec: async (sql) => {
    try { await principal.query(sql); } catch (e) { await principal.query("rollback").catch(() => {}); throw e; }
  },
};
const q = async (sql, p = []) => (await db.query(sql, p)).rows;
const um = async (sql, p = []) => Object.values((await q(sql, p))[0] ?? { x: undefined })[0];

await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  set check_function_bodies = off;
`);
await db.exec(ler(dir + "/tabelas.sql"));
await db.exec(ler(dir + "/funcoes.sql"));
await db.exec(ler(repo + "/supabase/migrations-aplicadas/_backup_ifood_registrar_pedido_antes_estoque.sql"));


const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [L, L2, ADM1, ADM2, C1, PRATO, COMBO] = [1, 2, 3, 4, 5, 10, 11].map(id);
await db.exec(`
  insert into lojas (id, slug, nome) values ('${L}','loja-a','A'), ('${L2}','loja-b','B');
  insert into loja_config (loja_id, aberto, abertura_automatica) values ('${L}', true, false), ('${L2}', true, false);
  insert into perfis (id, nome, sobrenome, celular) values ('${ADM1}','Adm','Um','1'),('${ADM2}','Adm','Dois','2'),('${C1}','Cli','Um','3');
  insert into loja_admins values ('${L}','${ADM1}'), ('${L2}','${ADM2}');
  insert into produtos (id, loja_id, nome, preco) values ('${PRATO}','${L}','X-Bacon',30), ('${COMBO}','${L}','Combo Bacon',50);
`);

let passou = 0;
const falhas = [];
const grupo = (t) => console.log(`\n== ${t}`);
const ok = (nome, cond, obtido = "") => {
  if (cond) { passou++; console.log("  passou  " + nome); }
  else { falhas.push(nome); console.log("  FALHOU  " + nome + "  -> " + JSON.stringify(obtido)); }
};
const erro = async (f) => { try { await f(); return null; } catch (e) { return e.message; } };

const M = (n) => ler(repo + "/supabase/migrations-aplicadas/" + n);
for (const m of ["2026-12-17_estoque.sql", "2026-12-17_estoque_99food.sql", "2026-12-18_estoque_contagem.sql", "2026-12-19_expedicao.sql", "2026-12-20_promocoes_margem.sql", "2026-12-21_frete_margem.sql"]) await db.exec(M(m));
await db.exec("set check_function_bodies = on;");
for (const m of ["2026-12-22_ingredientes.sql", "2026-12-22_ingredientes_checkout.sql"]) await db.exec(M(m));
await db.exec(`create table if not exists clientes_manuais (id uuid primary key default gen_random_uuid(), loja_id uuid not null references lojas(id), nome text not null, celular text);`);
const P = (n) => { const d = repo + "/supabase/migrations-aplicadas/" + n; try { return ler(d); } catch { return ler(repo + "/supabase/migrations-pendentes/" + n); } };
await db.exec(P("2027-01-02_caixa_fiado.sql"));
await db.exec(P("2027-01-05_balcao_desconto.sql"));
await db.exec(P("2027-01-06_balcao_entrega.sql"));
await db.exec(P("2027-01-07_motivo_cancelamento.sql"));

const FIADO = id(30);
await db.exec(`insert into clientes_manuais (id, loja_id, nome) values ('${FIADO}','${L}','Seu João');`);
const chamar = async (uid, fn, args, cli = principal) => {
  const ks = Object.keys(args);
  const vals = ks.map((k) => (args[k] !== null && typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k]));
  try {
    await cli.query(`set test.uid = '${uid}'; set role authenticated;`);
    return { data: (await cli.query(`select ${fn}(${ks.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`, vals)).rows[0].r, error: null };
  } catch (e) { return { data: null, error: e.message }; }
  finally { await cli.query(`reset role; set test.uid = '';`).catch(() => {}); }
};
const vender = (extra = {}, cli, uid = ADM1) => chamar(uid, "balcao_vender", { p_loja_id: L, p_chave: randomUUID(), p_itens: [{ produto_id: PRATO, quantidade: 1 }], p_pagamentos: [{ forma: "dinheiro", valor: 30 }], p_total: 30, ...extra }, cli);
const gaveta = () => um(`select _caixa_dinheiro(id) from caixa_sessoes where loja_id='${L}' and fechado_em is null`).then(Number);
const deve = () => um(`select coalesce(sum(valor),0) from fiado_lancamentos where cliente_id='${FIADO}'`).then(Number);

grupo("caixa e venda");
ok("sem caixa aberto não vende", /Abra o caixa/.test((await vender()).error));
ok("cliente comum não abre caixa", /Acesso negado/.test((await chamar(C1, "caixa_abrir", { p_loja_id: L, p_valor: 10 })).error));
ok("admin de outra loja não abre", /Acesso negado/.test((await chamar(ADM2, "caixa_abrir", { p_loja_id: L, p_valor: 10 })).error));
ok("abre", (await chamar(ADM1, "caixa_abrir", { p_loja_id: L, p_valor: 100 })).error === null);
ok("não abre duas vezes", /já está aberto/.test((await chamar(ADM1, "caixa_abrir", { p_loja_id: L, p_valor: 1 })).error));
await db.exec(`insert into estoque_produtos (produto_id, loja_id, ativo, saldo) values ('${PRATO}','${L}',true,10)`);
const chave = randomUUID();
const v1 = await vender({ p_chave: chave, p_recebido: 50 });
ok("vende e dá troco", v1.error === null && Number(v1.data.troco) === 20, v1);
ok("baixa o estoque", Number(await um(`select saldo from estoque_produtos where produto_id='${PRATO}'`)) === 9);
ok("sem reserva sobrando", Number(await um(`select count(*) from estoque_reservas`)) === 0);
const rep = await vender({ p_chave: chave, p_recebido: 50 });
ok("clique repetido não duplica", rep.data?.repetida === true && rep.data.id === v1.data.id && (await gaveta()) === 130, rep);
ok("total diferente é recusado", /total mudou/.test((await vender({ p_total: 25 })).error));
ok("pagamento que não fecha é recusado", /não fecham/.test((await vender({ p_pagamentos: [{ forma: "pix", valor: 10 }] })).error));
ok("recebido menor é recusado", /menor/.test((await vender({ p_recebido: 5 })).error));
ok("fiado sem cliente é recusado", /cliente do fiado/.test((await vender({ p_pagamentos: [{ forma: "fiado", valor: 30 }] })).error));
ok("recusa não deixa pedido nem estoque", Number(await um(`select count(*) from pedidos where origem='balcao'`)) === 1);
const misto = await vender({ p_pagamentos: [{ forma: "dinheiro", valor: 10 }, { forma: "pix", valor: 5 }, { forma: "fiado", valor: 15 }], p_cliente_fiado: FIADO, p_entregue: true });
ok("pagamento dividido", misto.error === null && (await gaveta()) === 140 && (await deve()) === 15, misto);
ok("venda entregue já sai como retirada", (await um(`select status||'/'||pagamento_metodo from pedidos where id='${misto.data.id}'`)) === "retirado/misto");
ok("balcão não vira transação do site", Number(await um(`select count(*) from information_schema.tables where table_name='transacoes'`)) === 0 || Number(await um(`select count(*) from transacoes`)) === 0);

grupo("receita de ingrediente");
const g = id(40);
await db.exec(`insert into ingredientes (id, loja_id, nome, base, saldo) values ('${g}','${L}','Carne','g',1000); insert into produto_ficha (produto_id, loja_id, ativa) values ('${COMBO}','${L}',true); insert into ficha_linhas (loja_id, produto_id, ingrediente_id, quantidade) values ('${L}','${COMBO}','${g}',200);`);
const comb = await vender({ p_itens: [{ produto_id: COMBO, quantidade: 2 }], p_pagamentos: [{ forma: "credito", valor: 100 }], p_total: 100 });
ok("baixa o ingrediente", comb.error === null && Number(await um(`select saldo from ingredientes where id='${g}'`)) === 600, comb);

grupo("caixa: sangria, fiado, cancelamento e fechamento");
ok("sangria maior que o dinheiro é recusada", /Não há esse valor/.test((await chamar(ADM1, "caixa_movimentar", { p_loja_id: L, p_tipo: "sangria", p_valor: 1000, p_motivo: "x" })).error));
await chamar(ADM1, "caixa_movimentar", { p_loja_id: L, p_tipo: "sangria", p_valor: 40, p_motivo: "gelo" });
ok("sangria sai do dinheiro", (await gaveta()) === 100);
const db2 = await conectar(), db3 = await conectar();
const rec = await Promise.all([db2, db3].map((c) => chamar(ADM1, "fiado_receber", { p_loja_id: L, p_cliente_id: FIADO, p_valor: 15, p_forma: "dinheiro" }, c)));
ok("dois recebimentos juntos: só um passa", rec.filter((r) => !r.error).length === 1 && (await deve()) === 0 && (await gaveta()) === 115, rec);
const c1 = await chamar(ADM1, "balcao_cancelar", { p_pedido_id: v1.data.id });
ok("cancela e devolve o dinheiro", c1.error === null && (await gaveta()) === 85, c1);
await chamar(ADM1, "balcao_cancelar", { p_pedido_id: v1.data.id });
ok("cancelar de novo não devolve outra vez", (await gaveta()) === 85);
ok("outra loja não cancela", /não encontrada/.test((await chamar(ADM2, "balcao_cancelar", { p_pedido_id: comb.data.id })).error));
const corrida = await Promise.all([vender({}, db2), chamar(ADM1, "caixa_fechar", { p_loja_id: L, p_contado: 80 }, db3)]);
const sessao = (await q(`select valor_esperado, (select _caixa_dinheiro(id)) as real from caixa_sessoes where loja_id='${L}'`))[0];
ok("venda junto com fechamento não desencontra", corrida[1].error === null && Number(sessao.valor_esperado) === Number(sessao.real), [corrida, sessao]);
ok("cancelar com caixa fechado pede para abrir", /Abra o caixa/.test((await chamar(ADM1, "balcao_cancelar", { p_pedido_id: misto.data.id })).error));
const antes = Number(sessao.real);
await chamar(ADM1, "caixa_abrir", { p_loja_id: L, p_valor: 50 });
ok("cancela no caixa de hoje", (await chamar(ADM1, "balcao_cancelar", { p_pedido_id: misto.data.id })).error === null && (await gaveta()) === 40);
ok("o caixa fechado não muda", Number(await um(`select _caixa_dinheiro(id) from caixa_sessoes where fechado_em is not null`)) === antes);
ok("cliente pago e venda cancelada fica com crédito", (await deve()) === -15);
ok("cliente com fiado não pode ser apagado", !!(await erro(() => db.query(`delete from clientes_manuais where id='${FIADO}'`))));
ok("admin não grava direto nas tabelas", !!(await erro(async () => { try { await db.query("set role authenticated"); await db.query(`update caixa_sessoes set valor_inicial = 0`); } finally { await db.query("reset role"); } })));
await db2.end(); await db3.end();

grupo("estoque no cancelamento");
const estoque = () => um(`select saldo from estoque_produtos where produto_id='${PRATO}'`).then(Number);
const carne = () => um(`select saldo from ingredientes where id='${g}'`).then(Number);
let e0 = await estoque(), k0 = await carne();
const va = await vender(), vb = await vender({ p_itens: [{ produto_id: COMBO, quantidade: 1 }], p_pagamentos: [{ forma: "pix", valor: 50 }], p_total: 50 });
await chamar(ADM1, "balcao_cancelar", { p_pedido_id: va.data.id });
await chamar(ADM1, "balcao_cancelar", { p_pedido_id: vb.data.id });
ok("cancelar devolve produto e ingrediente", (await estoque()) === e0 && (await carne()) === k0, [await estoque(), e0, await carne(), k0]);
const vc = await vender();
ok("perda não devolve", (await chamar(ADM1, "balcao_cancelar", { p_pedido_id: vc.data.id, p_destino: "perda" })).error === null && (await estoque()) === e0 - 1);

grupo("mesmo preço do site (tamanho, adicional, promoção, ficha)");
const [PZ, TAM, GRP, OPC] = [50, 51, 52, 53].map(id);
await db.exec(`
  insert into produtos (id, loja_id, nome, preco, categoria) values ('${PZ}','${L}','Suco',10,'Bebidas');
  insert into produto_tamanhos (id, produto_id, nome, preco) values ('${TAM}','${PZ}','500 ml',17.99);
  insert into produto_grupos (id, produto_id, nome, minimo, maximo) values ('${GRP}','${PZ}','Extra',1,3);
  insert into produto_opcoes (id, grupo_id, nome, preco) values ('${OPC}','${GRP}','Gengibre',2.35);
  insert into promocoes (loja_id, nome, escopo, percentual, produto_id) values ('${L}','Oferta','produto',33,'${PZ}');
  insert into produto_ficha (produto_id, loja_id, ativa) values ('${PZ}','${L}',true);
  insert into ficha_linhas (loja_id, produto_id, tamanho_id, ingrediente_id, quantidade) values ('${L}','${PZ}','${TAM}','${g}',7);
  insert into ficha_linhas (loja_id, produto_id, opcao_id, ingrediente_id, quantidade) values ('${L}','${PZ}','${OPC}','${g}',3);
`);
const carrinho = [{ produto_id: PZ, tamanho_id: TAM, quantidade: 3, opcoes: [{ opcao_id: OPC, quantidade: 2 }] }, { produto_id: PRATO, quantidade: 1 }];
const doSite = await um(`select _criar_pedido_core('${C1}','${L}',$1,'mercado_pago','pix')`, [JSON.stringify(carrinho)]);
const totalSite = Number(await um(`select valor_total from pedidos where id='${doSite}'`));
k0 = await carne();
const par = await vender({ p_itens: carrinho, p_total: totalSite, p_pagamentos: [{ forma: "pix", valor: totalSite }] });
const linhas = (p) => q(`select produto_id, tamanho_id, quantidade, preco_no_momento, preco_original, opcoes::text from pedido_itens where pedido_id='${p}' order by produto_id`);
ok("total igual ao do site", par.error === null && Number(par.data.total) === totalSite, [par, totalSite]);
ok("itens iguais aos do site", JSON.stringify(await linhas(par.data.id)) === JSON.stringify(await linhas(doSite)));
ok("ficha com tamanho e adicional baixa", (await carne()) === k0 - (7 * 3 + 3 * 2 * 3), [k0, await carne()]);
ok("complemento obrigatório vale no balcão", /complementos/.test((await vender({ p_itens: [{ produto_id: PZ, tamanho_id: TAM, quantidade: 1 }] })).error));
await db.exec(`update estoque_reservas set expira_em = now() - interval '1 minute'`);

grupo("pedido do site continua igual");
const site = await um(`select _criar_pedido_core('${C1}','${L}','[{"produto_id":"${PRATO}","quantidade":1}]','mercado_pago','pix')`);
const saldoAntes = Number(await um(`select saldo from estoque_produtos where produto_id='${PRATO}'`));
await db.exec(`update pedidos set status='em_preparo' where id='${site}'`);
ok("pago pelo site baixa o estoque", Number(await um(`select saldo from estoque_produtos where produto_id='${PRATO}'`)) === saldoAntes - 1);

grupo("desconto");
await db.exec(`update estoque_produtos set saldo = 100 where produto_id='${PRATO}'`);
const comDesconto = (tipo, valor, total, extra = {}) => vender({ p_desconto_tipo: tipo, p_desconto: valor, p_total: total, p_pagamentos: [{ forma: "pix", valor: total }], ...extra });
const dv = await comDesconto("valor", 5.5, 24.5);
const lido = async (idp) => (await q(`select valor_total, origem_dados->'desconto' as d from pedidos where id='${idp}'`))[0];
ok("desconto em valor", dv.error === null && Number((await lido(dv.data.id)).valor_total) === 24.5, dv);
ok("fica registrado com quem deu", (await lido(dv.data.id)).d.por === ADM1 && Number((await lido(dv.data.id)).d.subtotal) === 30);
ok("o item guarda o preço cheio", Number(await um(`select preco_no_momento from pedido_itens where pedido_id='${dv.data.id}'`)) === 30);
const dp = await comDesconto("percentual", 33.33, 20);
ok("percentual arredonda no centavo", dp.error === null && Number((await lido(dp.data.id)).d.valor) === 10, dp);
ok("tela não inventa o total", /total mudou/.test((await comDesconto("valor", 5, 20)).error));
ok("desconto de 100% é recusado", /menor que o total/.test((await comDesconto("percentual", 100, 1)).error));
ok("desconto maior que os itens é recusado", /menor que o total/.test((await comDesconto("valor", 1e12, 1)).error));
ok("negativo e tipo errado são recusados", /inválido/.test((await comDesconto("valor", -5, 35)).error) && /inválido/.test((await comDesconto("x", 5, 25)).error));
ok("sem desconto não grava a chave", (await um(`select origem_dados ? 'desconto' from pedidos where id='${(await vender()).data.id}'`)) === false);
ok("anônimo não vende", (await um(`select has_function_privilege('anon', oid, 'execute') from pg_proc where proname='balcao_vender'`)) === false);
ok("existe uma única balcao_vender", Number(await um(`select count(*) from pg_proc where proname='balcao_vender'`)) === 1);

grupo("pedido por telefone com entrega");
await db.exec(`update loja_config set entrega_ativa = true, raio_max_km = 10, entrega_acrescimo_min = 15, faixas_entrega = '[{"ate_km":3,"taxa":5},{"ate_km":8,"taxa":9}]' where loja_id='${L}'`);
const END = { cep: "74000000", logradouro: "Rua 1", numero: "10", cidade: "Goiânia", uf: "GO" };
const entrega = (extra = {}, uid) => vender({ p_entrega: END, p_taxa: 5, p_distancia: 2, p_nome: "Ana", p_telefone: "(62) 99999-0000", p_total: 35, p_pagamentos: [{ forma: "dinheiro", valor: 35 }], ...extra }, undefined, uid);
let g0 = await gaveta();
const e1 = await entrega();
const linha = async (idp) => (await q(`select tipo_entrega, entrega_status, taxa_entrega, valor_total, cliente_celular_externo, origem_dados from pedidos where id='${idp}'`))[0];
ok("registra com taxa da regra", e1.error === null && Number((await linha(e1.data.id)).taxa_entrega) === 5 && (await linha(e1.data.id)).entrega_status === "aguardando_despacho" && (await gaveta()) === g0 + 35, e1);
ok("taxa forjada é recusada", /taxa de entrega mudou/.test((await entrega({ p_taxa: 1, p_total: 31, p_pagamentos: [{ forma: "pix", valor: 31 }] })).error));
ok("fora da área é recusado", /fora da área/.test((await entrega({ p_distancia: 9 })).error));
ok("sem telefone é recusado", /telefone/.test((await entrega({ p_telefone: "" })).error));
ok("endereço incompleto é recusado", /endereço/.test((await entrega({ p_entrega: { cep: "1" } })).error));
ok("outra loja não vende nesta", /Acesso negado/.test((await entrega({}, ADM2)).error));
const ed = await entrega({ p_desconto_tipo: "percentual", p_desconto: 50, p_total: 20, p_pagamentos: [{ forma: "pix", valor: 20 }] });
ok("desconto não pega a taxa", ed.error === null && Number((await linha(ed.data.id)).valor_total) === 20, ed);
g0 = await gaveta();
const np = await entrega({ p_pagar_na_entrega: true, p_recebido: 50 });
ok("paga na entrega não mexe no caixa", np.error === null && (await gaveta()) === g0 && (await linha(np.data.id)).origem_dados.a_receber === true && Number(np.data.troco) === 15, np);
ok("outra loja não recebe", /não encontrada/.test((await chamar(ADM2, "balcao_receber", { p_pedido_id: np.data.id })).error));
const dois = await Promise.all([await conectar(), await conectar()].map(async (c) => { const r = await chamar(ADM1, "balcao_receber", { p_pedido_id: np.data.id }, c); await c.end(); return r; }));
ok("receber duas vezes entra uma", dois.every((r) => !r.error) && (await gaveta()) === g0 + 35, [dois, await gaveta()]);
await db.exec(`update pedidos set status='finalizado' where id='${e1.data.id}'`);
const resp = await chamar(ADM1, "pedido_definir_responsavel", { p_id: e1.data.id, p_nome: "Zé", p_visto: null });
ok("dá para definir o entregador", resp.error === null, resp);
ok("saiu para entrega e entregue funcionam", (await chamar(ADM1, "atualizar_entrega_pedido", { p_id: np.data.id, p_entrega_status: "a_caminho" })).error === null && (await chamar(ADM1, "atualizar_entrega_pedido", { p_id: np.data.id, p_entrega_status: "entregue" })).error === null);
const nr = await entrega({ p_pagar_na_entrega: true });
g0 = await gaveta();
ok("cancelar sem ter recebido não estorna", (await chamar(ADM1, "balcao_cancelar", { p_pedido_id: nr.data.id })).error === null && (await gaveta()) === g0);
ok("cancelada não é recebida", /cancelada/.test((await chamar(ADM1, "balcao_receber", { p_pedido_id: nr.data.id })).error));
ok("anônimo sem acesso", (await um(`select bool_or(has_function_privilege('anon', oid, 'execute')) from pg_proc where proname in ('balcao_vender','balcao_receber')`)) === false);
ok("existe uma única balcao_vender", Number(await um(`select count(*) from pg_proc where proname='balcao_vender'`)) === 1);

grupo("motivo do cancelamento");
const vm = (await vender()).data.id;
const motivo = (uid, m = "cliente desistiu") => chamar(uid, "pedido_motivo_cancelamento", { p_pedido_id: vm, p_motivo: m });
ok("pedido não cancelado é recusado", /não está cancelado/.test((await motivo(ADM1)).error));
await chamar(ADM1, "balcao_cancelar", { p_pedido_id: vm });
ok("outra loja e cliente não gravam", /não encontrado/.test((await motivo(ADM2)).error) && /não encontrado/.test((await motivo(C1)).error));
ok("vazio é recusado", /motivo/.test((await motivo(ADM1, "  ")).error));
ok("grava com autor", (await motivo(ADM1)).error === null && (await um(`select criado_por from pedido_cancelamentos where pedido_id='${vm}'`)) === ADM1);
ok("anônimo sem acesso", (await um(`select has_function_privilege('anon','pedido_motivo_cancelamento(uuid,text)','execute')`)) === false && (await um(`select has_table_privilege('anon','pedido_cancelamentos','select')`)) === false);
ok("desfaz o motivo", (await erro(() => db.exec(P("_rollback_2027-01-07_motivo_cancelamento.sql")))) === null);

grupo("rollback");
ok("desfaz a entrega", (await erro(() => db.exec(P("_rollback_2027-01-06_balcao_entrega.sql")))) === null);
ok("desfaz o desconto", (await erro(() => db.exec(P("_rollback_2027-01-05_balcao_desconto.sql")))) === null);
ok("venda normal segue depois de desfazer", (await vender()).error === null);
await db.exec(`delete from fiado_lancamentos; delete from caixa_movimentos; delete from pedido_itens where pedido_id in (select id from pedidos where origem='balcao'); delete from pedidos where origem='balcao';`).catch(() => {});
ok("desfaz", (await erro(() => db.exec(P("_rollback_2027-01-02_caixa_fiado.sql")))) === null);

console.log(`\n${passou} passaram, ${falhas.length} falharam`);
process.exit(falhas.length ? 1 : 0);
