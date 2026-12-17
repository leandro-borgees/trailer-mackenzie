// Regressão do estoque (migration 2026-12-17) num Postgres 17 descartável. Ver README.md desta pasta.
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const { PG_BIN, PG_DEPS } = process.env;
if (!PG_BIN || !PG_DEPS) {
  console.error("Defina PG_BIN (pasta com postgres/initdb/pg_ctl) e PG_DEPS (pasta onde o pacote npm `pg` está instalado).");
  process.exit(2);
}
const pg = createRequire(join(PG_DEPS, "package.json"))("pg");
const aqui = dirname(fileURLToPath(import.meta.url));
const dir = join(aqui, "fixture");
const repo = join(aqui, "..", "..", "..");
const ler = (p) => readFileSync(p, "utf8");

const porta = 54997;
const dados = mkdtempSync(join(tmpdir(), "estoque-pg-"));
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
const [L1, L2, ADM1, ADM2, C1, C2, A, B, LIVRE, OUTRA] = [1, 2, 3, 4, 5, 6, 10, 11, 12, 20].map(id);
await db.exec(`
  insert into lojas (id, slug, nome) values ('${L1}','loja-a','A'), ('${L2}','loja-b','B');
  insert into loja_config (loja_id) values ('${L1}'), ('${L2}');
  insert into perfis (id, nome, sobrenome, celular) values ('${ADM1}','Adm','Um','1'),('${ADM2}','Adm','Dois','2'),('${C1}','Cli','Um','3'),('${C2}','Cli','Dois','4');
  insert into loja_admins values ('${L1}','${ADM1}'), ('${L2}','${ADM2}');
  insert into produtos (id, loja_id, nome, preco, ifood_item_id) values
    ('${A}','${L1}','Refri',6,'if-refri'), ('${B}','${L1}','Burger',20,'if-burger'),
    ('${LIVRE}','${L1}','Agua',4,null), ('${OUTRA}','${L2}','Refri',6,'if-outra-loja');
`);

let passou = 0;
const falhas = [];
const grupo = (t) => console.log(`\n== ${t}`);
const ok = (nome, cond, obtido = "") => {
  if (cond) { passou++; console.log("  passou  " + nome); }
  else { falhas.push(nome); console.log("  FALHOU  " + nome + "  -> " + JSON.stringify(obtido)); }
};
const erro = async (f) => { try { await f(); return null; } catch (e) { return e.message; } };
const como = async (uid, f, role = "authenticated") => {
  await db.exec(`set test.uid = '${uid ?? ""}'; set role ${role};`);
  try { return await f(); } finally { await db.exec(`reset role; set test.uid = '';`); }
};
const comprar = (cliente, itens) =>
  um(`select _criar_pedido_core($1, $2, $3::jsonb, 'mercado_pago', 'pix')`, [cliente, L1, JSON.stringify(itens.map(([p, n]) => ({ produto_id: p, quantidade: n })))]);
const confirmar = (p, ref = "pay-1") => q(`select confirmar_pagamento_pedido($1, $2)`, [p, ref]);
const pedido = async (p) => (await q(`select * from pedidos where id = $1`, [p]))[0];
const saldo = (p) => um(`select saldo from estoque_produtos where produto_id = $1`, [p]);
const vendas = (p) => um(`select count(*)::int from estoque_movimentos where pedido_id = $1 and tipo = 'venda'`, [p]);
const reservas = () => um(`select count(*)::int from estoque_reservas`);
const vencer = (p) => q(`update estoque_reservas set expira_em = now() - interval '1 minute' where pedido_id = $1`, [p]);
const zerar = async (a, b = 50) => {
  await db.exec(`delete from estoque_reservas; delete from transacoes; delete from clientes_loja; delete from pedidos;
    update estoque_produtos set saldo = ${a}, ativo = true where produto_id = '${A}';
    update estoque_produtos set saldo = ${b}, ativo = true where produto_id = '${B}';`);
};

grupo("1. migração sobre o esquema de produção");
const coreAntes = await um(`select pg_get_functiondef('_criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)'::regprocedure)`);
// compatibilidade: um pedido feito ANTES da migração, pagável depois dela
const antigo = await comprar(C1, [[A, 1]]);
const eMig = await erro(() => db.exec(ler(repo + "/supabase/migrations-aplicadas/2026-12-17_estoque.sql")));
ok("roda inteira, sem erro", eMig === null, eMig);
if (eMig) process.exit(1);
await db.exec("set check_function_bodies = on");
const coreDepois = await um(`select pg_get_functiondef('_criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)'::regprocedure)`);
const bloco = coreDepois.match(/  perform 1 from estoque_produtos e[\s\S]*?    for update;\n\n/)?.[0] ?? "";
ok("a única diferença no checkout é o bloco de bloqueio", bloco && coreDepois.replace(bloco, "") === coreAntes);
await confirmar(antigo);
ok("pedido criado antes da migração confirma normalmente depois", (await pedido(antigo)).status === "em_preparo");

grupo("2. produto sem controle continua vendendo");
let p = await comprar(C1, [[LIVRE, 999]]);
ok("checkout de 999 unidades passa", !!p);
await confirmar(p);
ok("pagamento leva pra em_preparo", (await pedido(p)).status === "em_preparo");
ok("transação criada pelo trigger de produção", (await um(`select count(*)::int from transacoes where pedido_id = $1`, [p])) === 1);

grupo("3. ligar controle e movimentar");
await como(ADM1, () => q(`select estoque_ativar($1, 10, 2, 3)`, [A]));
await como(ADM1, () => q(`select estoque_ativar($1, 50)`, [B]));
ok("contagem inicial vira saldo", (await saldo(A)) === 10);
await como(ADM1, () => q(`select estoque_ativar($1, 99)`, [A]));
ok("ligar de novo não recomeça o saldo", (await saldo(A)) === 10);
const chave = id(900);
await como(ADM1, () => q(`select estoque_movimentar($1,'entrada',5,'',$2)`, [A, chave]));
await como(ADM1, () => q(`select estoque_movimentar($1,'entrada',5,'',$2)`, [A, chave]));
ok("entrada com a mesma chave não duplica", (await saldo(A)) === 15);
await como(ADM1, () => q(`select estoque_movimentar($1,'perda',3,'caiu',$2)`, [A, id(901)]));
ok("perda desconta", (await saldo(A)) === 12);
ok("perda maior que o saldo é recusada", !!(await erro(() => como(ADM1, () => q(`select estoque_movimentar($1,'perda',99,'',$2)`, [A, id(902)])))));
await como(ADM1, () => q(`select estoque_movimentar($1,'ajuste',7,'',$2)`, [A, id(903)]));
ok("ajuste por contagem define o saldo", (await saldo(A)) === 7);

grupo("4. carrinhos com os mesmos itens em ordem inversa");
await zerar(10);
const plano = (await q(`explain (costs off) select 1 from estoque_produtos e where e.loja_id = '${L1}' and e.ativo and e.produto_id in ('${B}','${A}') order by e.produto_id for update`)).map((r) => Object.values(r)[0]);
console.log("    plano: " + plano.map((l) => l.trim()).join(" | "));
ok("o Postgres trava as linhas já ordenadas (LockRows acima de Sort ou de índice por produto_id)", plano[0].includes("LockRows") && plano.some((l) => /Sort Key: (e\.)?produto_id|Index Scan using estoque_produtos_pkey/.test(l)), plano);
ok("o bloqueio vem antes do primeiro insert em pedido_itens", coreDepois.indexOf("perform 1 from estoque_produtos") < coreDepois.indexOf("insert into pedido_itens"));
let p1 = await comprar(C1, [[A, 2], [B, 3]]);
let p2 = await comprar(C2, [[B, 4], [A, 1]]);
ok("carrinho A,B e carrinho B,A reservam os dois", (await reservas()) === 4);
await confirmar(p2, "r2"); await confirmar(p1, "r1");
ok("confirmados em ordem trocada, saldos batem (10-3, 50-7)", (await saldo(A)) === 7 && (await saldo(B)) === 43);

grupo("5. dois clientes, última unidade");
await zerar(1);
p1 = await comprar(C1, [[A, 1]]);
ok("o primeiro reserva", (await reservas()) === 1);
let msg = await erro(() => comprar(C2, [[A, 1]]));
ok('o segundo recebe: "Refri" esgotou. Remova o item e tente novamente.', msg === '"Refri" esgotou. Remova o item e tente novamente.', msg);
ok("o segundo não deixa pedido pela metade", (await um(`select count(*)::int from pedidos`)) === 1);
await confirmar(p1);
ok("o primeiro paga e o saldo vai a 0", (await saldo(A)) === 0);
await zerar(3);
msg = await erro(() => comprar(C1, [[A, 2], [A, 2]]));
ok("mesmo produto em duas linhas do carrinho soma na conferência", msg?.startsWith("Não há unidades suficientes"), msg);
ok("e o carrinho recusado não deixa reserva", (await reservas()) === 0);

grupo("6. aprovação depois de a reserva vencer, ainda com saldo");
await zerar(5);
p1 = await comprar(C1, [[A, 2]]);
await vencer(p1);
await confirmar(p1, "tarde-ok");
let r = await pedido(p1);
ok("vai pra em_preparo", r.status === "em_preparo" && r.estoque_pendente_em === null);
ok("baixa na mesma transação (5 -> 3)", (await saldo(A)) === 3 && (await vendas(p1)) === 1);
await confirmar(p1, "tarde-ok"); await confirmar(p1, "tarde-ok");
ok("callback reenviado 2x: continua 3, uma baixa só", (await saldo(A)) === 3 && (await vendas(p1)) === 1);

grupo("7. aprovação depois de a unidade já ter sido vendida");
await zerar(1);
p1 = await comprar(C1, [[A, 1]]);
await vencer(p1);
p2 = await comprar(C2, [[A, 1]]);
ok("com a reserva vencida, outro cliente consegue comprar", !!p2);
await confirmar(p2, "outro");
ok("o outro paga e leva a unidade", (await saldo(A)) === 0);
await confirmar(p1, "tarde-sem");
r = await pedido(p1);
ok("o pagamento fica registrado (referência)", r.pagamento_referencia === "tarde-sem");
ok("fica sinalizado como pendente", r.estoque_pendente_em !== null);
ok("não vai pro preparo", r.status === "aguardando_pagamento" && r.pronto_estimado_em === null);
ok("saldo não fica negativo", (await saldo(A)) === 0);
ok("nenhuma baixa e nenhuma venda em transacoes", (await vendas(p1)) === 0 && (await um(`select count(*)::int from transacoes where pedido_id = $1`, [p1])) === 0);
const marca = r.estoque_pendente_em.toISOString();
await confirmar(p1, "tarde-sem");
r = await pedido(p1);
ok("callback reenviado com pendência aberta não muda nada", r.status === "aguardando_pagamento" && r.estoque_pendente_em.toISOString() === marca && (await vendas(p1)) === 0);
for (const s of ["em_preparo", "finalizado", "retirado"]) {
  msg = await erro(() => como(ADM1, () => q(`select atualizar_status_pedido($1, $2)`, [p1, s])));
  ok(`não dá pra contornar mudando o status pra ${s}`, msg?.includes("pago sem estoque"), msg);
}
msg = await erro(() => como(ADM1, () => q(`select estoque_liberar_pedido_pago($1)`, [p1])));
ok("liberar sem repor é recusado", msg?.startsWith("Ainda não há unidades"), msg);
await como(ADM1, () => q(`select estoque_movimentar($1,'entrada',1,'',$2)`, [A, id(910)]));
await confirmar(p1, "tarde-sem");
ok("repor + reenvio do callback não libera sozinho (a decisão é do lojista)", (await pedido(p1)).status === "aguardando_pagamento");
await como(ADM1, () => q(`select estoque_liberar_pedido_pago($1)`, [p1]));
r = await pedido(p1);
ok("lojista libera depois de repor: em_preparo, com previsão", r.status === "em_preparo" && r.estoque_pendente_em === null && r.pronto_estimado_em !== null);
ok("com uma baixa e transação criada", (await saldo(A)) === 0 && (await vendas(p1)) === 1 && (await um(`select count(*)::int from transacoes where pedido_id = $1`, [p1])) === 1);
ok("liberar de novo é recusado", !!(await erro(() => como(ADM1, () => q(`select estoque_liberar_pedido_pago($1)`, [p1])))));
await confirmar(p1, "tarde-sem");
ok("callback depois de liberado não baixa de novo", (await vendas(p1)) === 1);

grupo("8. bordas da confirmação");
await zerar(2);
p1 = await comprar(C1, [[A, 2]]);
await vencer(p1);
p2 = await comprar(C2, [[A, 2]]);
await confirmar(p1, "vencido");
ok("reserva vencida não passa na frente de reserva válida de outro", (await pedido(p1)).estoque_pendente_em !== null && (await saldo(A)) === 2);
await confirmar(p2, "valido");
ok("o dono da reserva válida confirma", (await pedido(p2)).status === "em_preparo" && (await saldo(A)) === 0);
await zerar(2);
p1 = await comprar(C1, [[A, 2]]);
await como(ADM1, () => q(`select estoque_movimentar($1,'ajuste',1,'',$2)`, [A, id(911)]));
await confirmar(p1, "ajustado");
ok("contagem reduzida com reserva válida aberta: vira pendência, não saldo negativo", (await pedido(p1)).estoque_pendente_em !== null && (await saldo(A)) === 1);
await zerar(0, 50);
await q(`update estoque_produtos set saldo = 1 where produto_id = $1`, [A]);
p1 = await comprar(C1, [[A, 1], [B, 2]]);
await vencer(p1);
await q(`update estoque_produtos set saldo = 0 where produto_id = $1`, [A]);
await confirmar(p1, "parcial");
ok("falta um item de dois: nenhum dos dois é baixado", (await saldo(B)) === 50 && (await vendas(p1)) === 0);
await como(ADM1, () => q(`select atualizar_status_pedido($1, 'cancelado')`, [p1]));
ok("lojista cancela a pendência: cancelado, sem baixa", (await pedido(p1)).status === "cancelado" && (await vendas(p1)) === 0);
await confirmar(p1, "parcial");
ok("callback depois de cancelado não ressuscita o pedido", (await pedido(p1)).status === "cancelado");

grupo("9. pedido pago e depois cancelado");
for (const [destino, esperado, tipo] of [["retorno", 5, "retorno"], ["perda", 3, "perda_cancelamento"]]) {
  await zerar(5);
  p1 = await comprar(C1, [[A, 2]]);
  await confirmar(p1);
  await como(ADM1, () => q(`select atualizar_status_pedido($1, 'cancelado')`, [p1]));
  ok(`cancelar não mexe sozinho no saldo (${destino})`, (await saldo(A)) === 3);
  await como(ADM1, () => q(`select estoque_resolver_cancelamento($1,$2,$3)`, [p1, A, destino]));
  await como(ADM1, () => q(`select estoque_resolver_cancelamento($1,$2,$3)`, [p1, A, destino]));
  ok(`${destino} chamado 2x vale uma vez (saldo ${esperado})`, (await saldo(A)) === esperado && (await um(`select count(*)::int from estoque_movimentos where pedido_id = $1 and tipo = $2`, [p1, tipo])) === 1);
}

grupo("10. iFood");
await zerar(10);
const ifood = (origemId, itens, status = "em_preparo") =>
  um(`select ifood_registrar_pedido($1,$2,'1234',30,'Fulano',null,'{}'::jsonb,$3::jsonb,now(),$4)`, [L1, origemId, JSON.stringify(itens), status]);
let f1 = await ifood("if-1", [{ nome: "nome qualquer no iFood", quantidade: 3, preco_unitario: 6, item_id: "if-refri" }]);
ok("item com id vinculado baixa do produto certo (10 -> 7)", (await saldo(A)) === 7 && (await vendas(f1)) === 1);
ok("item vinculado não gera pendência", (await um(`select count(*)::int from estoque_sem_vinculo`)) === 0);
await ifood("if-1", [{ nome: "nome qualquer no iFood", quantidade: 3, preco_unitario: 6, item_id: "if-refri" }]);
ok("mesmo pedido reenviado não baixa de novo", (await saldo(A)) === 7);
let f2 = await ifood("if-2", [{ nome: "Refri", quantidade: 4, preco_unitario: 6, item_id: "id-desconhecido" }]);
ok("item sem vínculo, com o MESMO NOME de um produto, não desconta", (await saldo(A)) === 7 && (await saldo(B)) === 50);
let pend = await q(`select * from estoque_sem_vinculo where pedido_id = $1`, [f2]);
ok("item sem vínculo gera uma pendência com nome e quantidade", pend.length === 1 && pend[0].nome === "Refri" && pend[0].quantidade === 4);
await ifood("if-2", [{ nome: "Refri", quantidade: 4, preco_unitario: 6, item_id: "id-desconhecido" }]);
ok("reenvio não duplica a pendência", (await um(`select count(*)::int from estoque_sem_vinculo`)) === 1);
await ifood("if-3", [{ nome: "X", quantidade: 1, item_id: "if-outra-loja" }]);
ok("id de produto de OUTRA loja não vincula", (await saldo(OUTRA)) === undefined && (await um(`select count(*)::int from estoque_sem_vinculo`)) === 2);
await ifood("if-4", [{ nome: "X", quantidade: 1 }]);
ok("item sem id nenhum gera pendência", (await um(`select count(*)::int from estoque_sem_vinculo`)) === 3);
await ifood("if-5", [{ nome: "Misto", quantidade: 2, item_id: "if-burger" }, { nome: "Brinde", quantidade: 1, item_id: "zzz" }]);
ok("pedido misto: baixa o vinculado e gera pendência só do outro", (await saldo(B)) === 48 && (await um(`select count(*)::int from estoque_sem_vinculo`)) === 4);
let f6 = await ifood("if-6", [{ nome: "R", quantidade: 2, item_id: "if-refri" }], "cancelado");
ok("pedido que chega cancelado não baixa", (await saldo(A)) === 7 && (await vendas(f6)) === 0);
await ifood("if-7", [{ nome: "R", quantidade: 9, item_id: "if-refri" }]);
ok("iFood acima do saldo entra na fila e marca divergência (7 -> -2)", (await saldo(A)) === -2);
await como(ADM1, () => q(`select estoque_resolver_sem_vinculo($1)`, [pend[0].id]));
ok("lojista marca a pendência como conferida", (await um(`select count(*)::int from estoque_sem_vinculo where resolvido_em is null`)) === 3);
ok("evento de status do iFood continua funcionando", await um(`select ifood_atualizar_status($1,'if-1','finalizado')`, [L1]));

grupo("11. permissões entre lojas (RLS e grants)");
await zerar(5);
p1 = await comprar(C1, [[A, 1]]);
await ifood("if-rls", [{ nome: "Sem vinculo", quantidade: 1, item_id: "nao-existe" }]);
const idPend = await um(`select id from estoque_sem_vinculo limit 1`);
const tabelas = ["estoque_produtos", "estoque_movimentos", "estoque_reservas", "estoque_sem_vinculo"];
for (const t of tabelas) {
  const dono = await como(ADM1, () => um(`select count(*)::int from ${t}`));
  const vizinho = await como(ADM2, () => um(`select count(*)::int from ${t}`));
  const cliente = await como(C1, () => um(`select count(*)::int from ${t}`));
  ok(`${t}: dono vê ${dono}, admin de outra loja vê 0, cliente vê 0`, dono > 0 && vizinho === 0 && cliente === 0, { dono, vizinho, cliente });
  ok(`${t}: anônimo não lê`, /permission denied/.test(await erro(() => como(null, () => q(`select 1 from ${t}`), "anon")) ?? ""));
}
ok("admin não altera o saldo direto na tabela", /permission denied/.test(await erro(() => como(ADM1, () => q(`update estoque_produtos set saldo = 999`))) ?? ""));
const rpcs = [
  ["estoque_ativar", `select estoque_ativar('${LIVRE}', 1)`],
  ["estoque_configurar", `select estoque_configurar('${A}', false, null, null)`],
  ["estoque_movimentar", `select estoque_movimentar('${A}', 'entrada', 1, '', '${id(920)}')`],
  ["estoque_resolver_cancelamento", `select estoque_resolver_cancelamento('${p1}', '${A}', 'retorno')`],
  ["estoque_liberar_pedido_pago", `select estoque_liberar_pedido_pago('${p1}')`],
  ["estoque_resolver_sem_vinculo", `select estoque_resolver_sem_vinculo(${idPend})`],
];
for (const [nome, sql] of rpcs) {
  ok(`${nome}: admin de outra loja é recusado`, !!(await erro(() => como(ADM2, () => q(sql)))));
  ok(`${nome}: cliente comum é recusado`, !!(await erro(() => como(C1, () => q(sql)))));
  ok(`${nome}: anônimo sem permissão de execução`, /permission denied/.test(await erro(() => como(null, () => q(sql), "anon")) ?? ""));
}
await q(`update pedidos set estoque_pendente_em = now() where id = $1`, [p1]);
ok("pendência real: admin de outra loja não libera", !!(await erro(() => como(ADM2, () => q(`select estoque_liberar_pedido_pago($1)`, [p1])))) && (await pedido(p1)).status === "aguardando_pagamento");
for (const [nome, sql] of [
  ["_estoque_baixar", `select _estoque_baixar('${p1}', '${L1}', '${A}', 1)`],
  ["_estoque_falta", `select _estoque_falta('${p1}', '${L1}')`],
  ["_estoque_reservado", `select _estoque_reservado('${A}')`],
  ["_estoque_baixar_externo", `select _estoque_baixar_externo('${p1}', '${L1}')`],
  ["estoque_liberar_reserva", `select estoque_liberar_reserva('${p1}')`],
]) ok(`${nome}: nem o admin logado executa (interna)`, /permission denied/.test(await erro(() => como(ADM1, () => q(sql))) ?? ""));

grupo("12. liberar reserva quando a cobrança falha");
await zerar(1);
p1 = await comprar(C1, [[A, 1]]);
await como(null, () => q(`select estoque_liberar_reserva($1)`, [p1]), "service_role");
ok("service_role solta a reserva", (await reservas()) === 0);
ok("e outro cliente compra na hora", !!(await comprar(C2, [[A, 1]])));

grupo("13. compatibilidade com o código publicado");
await zerar(5);
await db.exec(`delete from estoque_produtos`);
p1 = await comprar(C1, [[A, 100], [B, 100]]);
await confirmar(p1);
ok("com a migração aplicada e ninguém usando estoque, checkout e pagamento são os de hoje", (await pedido(p1)).status === "em_preparo");
ok("iFood no formato que o código publicado envia (sem item_id) registra", !!(await ifood("if-antigo", [{ nome: "X-Burger", quantidade: 1, preco_unitario: 20, observacoes: null, opcoes: [] }])));
ok("e não cria pendência pra loja que não usa estoque", (await um(`select count(*)::int from estoque_sem_vinculo`)) === 0);
ok("colunas antigas de estoque em produtos seguem graváveis", (await erro(() => q(`update produtos set gerenciar_estoque = false, estoque_quantidade = null`))) === null);

grupo("14. taxa do gateway com conciliação");
await db.exec(`insert into estoque_produtos (produto_id, loja_id, ativo, saldo) values ('${A}','${L1}',true,1), ('${B}','${L1}',true,50) on conflict (produto_id) do update set ativo = true;`);
const comprarMP = comprar;
const trans = async (p) => (await q(`select * from transacoes where pedido_id = $1`, [p]))[0];
const taxa = (p, v) => como(null, () => q(`select registrar_taxa_gateway($1, $2)`, [p, v]), "service_role");
await zerar(5);
p1 = await comprarMP(C1, [[A, 1]]);
await confirmar(p1);
let t = await trans(p1);
ok("taxa indisponível no 1º evento: venda nasce com líquido pendente", t.taxa_pendente === true && Number(t.taxa_gateway) === 0);
await taxa(p1, 0.8);
t = await trans(p1);
ok("registro posterior completa a taxa e tira a pendência", t.taxa_pendente === false && Number(t.taxa_gateway) === 0.8);
await taxa(p1, 0.8); await taxa(p1, 0.8);
ok("reenvio do webhook: a taxa continua 0,80 (não soma)", Number((await trans(p1)).taxa_gateway) === 0.8);
await confirmar(p1);
await como(ADM1, () => q(`select atualizar_status_pedido($1, 'finalizado')`, [p1]));
ok("mudança de status depois não mexe na taxa", Number((await trans(p1)).taxa_gateway) === 0.8);
await zerar(1);
p1 = await comprarMP(C1, [[A, 1]]);
await vencer(p1);
p2 = await comprarMP(C2, [[A, 1]]);
await confirmar(p2);
await confirmar(p1);
ok("pagamento tardio sem saldo: ainda não há transação", (await trans(p1)) === undefined);
await taxa(p1, 1.23);
await como(ADM1, () => q(`select estoque_movimentar($1,'entrada',1,'',$2)`, [A, id(930)]));
await como(ADM1, () => q(`select estoque_liberar_pedido_pago($1)`, [p1]));
t = await trans(p1);
ok("aprovação posterior: a taxa que chegou antes entra quando o lojista libera", t.taxa_pendente === false && Number(t.taxa_gateway) === 1.23);
ok("admin logado não registra taxa", /permission denied/.test(await erro(() => como(ADM1, () => q(`select registrar_taxa_gateway($1, 5)`, [p1]))) ?? ""));
ok("admin logado não lê gateway_taxas", /permission denied/.test(await erro(() => como(ADM1, () => q(`select 1 from gateway_taxas`))) ?? ""));

grupo("15. estorno manual");
await zerar(1);
p1 = await comprarMP(C1, [[A, 1]]);
await vencer(p1);
p2 = await comprarMP(C2, [[A, 1]]);
await confirmar(p2);
await confirmar(p1, "pago-sem-estoque");
ok("pagamento tardio sem saldo fica registrado e sinalizado", (await pedido(p1)).pagamento_referencia === "pago-sem-estoque" && (await pedido(p1)).estoque_pendente_em !== null);
await como(ADM1, () => q(`select atualizar_status_pedido($1, 'cancelado')`, [p1]));
r = await pedido(p1);
ok("cancelar marca estorno pendente, e não devolvido", r.estorno_pendente_em !== null && r.estorno_feito_em === null);
ok("a transação nasce com estorno_status pendente e sem taxa a conciliar", (await trans(p1)).estorno_status === "pendente" && (await trans(p1)).taxa_pendente === false);
await confirmar(p1, "pago-sem-estoque");
ok("webhook reenviado não altera o estado da devolução", (await pedido(p1)).estorno_feito_em === null);
ok("admin de outra loja não confirma a devolução", !!(await erro(() => como(ADM2, () => q(`select estoque_confirmar_estorno($1)`, [p1])))));
ok("cliente não confirma a devolução", !!(await erro(() => como(C1, () => q(`select estoque_confirmar_estorno($1)`, [p1])))));
await como(ADM1, () => q(`select estoque_confirmar_estorno($1)`, [p1]));
r = await pedido(p1);
const feitoEm = r.estorno_feito_em?.toISOString();
ok("lojista confirma: pedido e transação ficam como devolvido", !!feitoEm && (await trans(p1)).estorno_status === "feito");
await como(ADM1, () => q(`select estoque_confirmar_estorno($1)`, [p1]));
ok("confirmar de novo mantém a data original", (await pedido(p1)).estorno_feito_em.toISOString() === feitoEm);
await zerar(5);
p1 = await comprarMP(C1, [[A, 1]]);
await confirmar(p1);
await como(ADM1, () => q(`select atualizar_status_pedido($1, 'cancelado')`, [p1]));
ok("cancelamento comum (com estoque) não vira estorno pendente", (await pedido(p1)).estorno_pendente_em === null);

grupo("16. duas conexões reais");
const sql = `select _criar_pedido_core($1, $2, $3::jsonb, 'mercado_pago', 'pix') as id`;
const args = (cli, itens) => [cli, L1, JSON.stringify(itens.map(([p, n]) => ({ produto_id: p, quantidade: n })))];
const c1 = await conectar(), c2 = await conectar();
const pid2 = (await c2.query("select pg_backend_pid() as p")).rows[0].p;
const esperandoTrava = async () => {
  for (let i = 0; i < 60; i++) {
    if ((await q(`select wait_event_type from pg_stat_activity where pid = $1`, [pid2]))[0]?.wait_event_type === "Lock") return true;
    await new Promise((s) => setTimeout(s, 50));
  }
  return false;
};
async function disputa(itens1, itens2, fim) {
  await c1.query("begin");
  await c1.query(sql, args(C1, itens1));
  await c2.query("begin");
  const segundo = c2.query(sql, args(C2, itens2)).then(() => null, (e) => e.message);
  const esperou = await esperandoTrava();
  await c1.query(fim);
  const erro2 = await segundo;
  await c2.query(erro2 ? "rollback" : "commit");
  return { esperou, erro2 };
}
await zerar(1);
let d = await disputa([[A, 1]], [[A, 1]], "commit");
ok("última unidade: o segundo cliente espera o primeiro terminar", d.esperou);
ok('última unidade: primeiro confirma, o segundo recebe "esgotou"', d.erro2 === '"Refri" esgotou. Remova o item e tente novamente.', d.erro2);
ok("última unidade: existe uma reserva só", (await reservas()) === 1);
await zerar(1);
d = await disputa([[A, 1]], [[A, 1]], "rollback");
ok("última unidade: se o primeiro desiste, o segundo leva", d.esperou && d.erro2 === null && (await reservas()) === 1, d);
await zerar(10);
d = await disputa([[A, 2], [B, 1]], [[B, 1], [A, 2]], "commit");
ok("ordem inversa: o segundo espera e os dois terminam", d.esperou && d.erro2 === null && (await reservas()) === 4, d);

async function martelar(rodadas) {
  let deadlocks = 0, outros = [];
  const um_ = async (c, cli, itens) => {
    await c.query("begin");
    try { await c.query(sql, args(cli, itens)); await c.query("commit"); }
    catch (e) { await c.query("rollback"); if (e.code === "40P01") deadlocks++; else outros.push(e.message); }
  };
  for (let i = 0; i < rodadas; i++) {
    await Promise.all([um_(c1, C1, [[A, 1], [B, 1]]), um_(c2, C2, [[B, 1], [A, 1]])]);
  }
  return { deadlocks, outros };
}
await zerar(1000000, 1000000);
let m = await martelar(400);
ok(`400 pares simultâneos em ordem inversa: 0 deadlocks (obtido ${m.deadlocks})`, m.deadlocks === 0 && m.outros.length === 0, m.outros.slice(0, 3));

// controle negativo: o mesmo teste, com o bloqueio ordenado retirado, precisa dar deadlock
await zerar(1000000, 1000000);
const semBloqueio = coreDepois.replace(bloco, "").replace(/\n(\s*)insert into pedido_itens/, "\n$1perform pg_sleep(0.01);\n$1insert into pedido_itens");
await db.exec(semBloqueio);
m = await martelar(150);
ok(`controle: sem o bloqueio ordenado, o mesmo teste dá deadlock (obtido ${m.deadlocks})`, m.deadlocks > 0, m);
await db.exec(coreDepois);

grupo("16b. contagem rápida (migration 2026-12-18)");
const eCont = await erro(() => db.exec(ler(repo + "/supabase/migrations-aplicadas/2026-12-18_estoque_contagem.sql")));
ok("a migration da contagem roda por cima da do estoque", eCont === null, eCont);
const movDe = () => um(`select coalesce(max(id), 0)::text from estoque_movimentos where produto_id = $1`, [A]);
const ajustes = () => um(`select count(*)::int from estoque_movimentos where produto_id = $1 and motivo = 'Contagem rápida'`, [A]);
const contar = async (n, visto, mov, chave, uid = ADM1, role = "authenticated") =>
  como(uid, () => um(`select estoque_contar($1, $2, $3, $4, $5)`, [A, n, visto, mov, chave]), role);
await zerar(12);
let mv = await movDe();
let rc = await contar(12, 12, mv, id(9301));
ok("contagem igual ao saldo: responde ok", rc.status === "ok" && rc.saldo === 12, rc);
ok("contagem igual: nenhuma movimentação", (await ajustes()) === 0);
ok("contagem igual: data e autor da contagem gravados", (await um(`select contado_em is not null and contado_por = $2 from estoque_produtos where produto_id = $1`, [A, ADM1])));
rc = await contar(20, 12, mv, id(9302));
ok("contagem diferente: saldo vira o contado", rc.status === "ok" && (await saldo(A)) === 20, rc);
ok("contagem diferente: um ajuste de +8 com autor", (await um(`select count(*)::int from estoque_movimentos where chave = $1 and tipo = 'ajuste' and delta = 8 and saldo_depois = 20 and usuario_id = $2`, [id(9302), ADM1])) === 1);
rc = await contar(20, 12, mv, id(9302));
ok("mesma chave de novo: não duplica", rc.status === "ok" && (await ajustes()) === 1 && (await saldo(A)) === 20, rc);
rc = await contar(15, 12, mv, id(9303));
ok("saldo visto velho: responde mudou e não grava", rc.status === "mudou" && rc.saldo === 20 && (await saldo(A)) === 20, rc);
mv = await movDe();
rc = await contar(15, 20, "0", id(9304));
ok("mesmo saldo mas movimentação nova (saiu e voltou): responde mudou", rc.status === "mudou" && (await saldo(A)) === 20, rc);
p1 = await comprar(C1, [[A, 3]]);
ok("existe uma reserva de checkout", (await reservas()) === 1);
mv = await movDe();
rc = await contar(18, 20, mv, id(9305));
ok("contagem com checkout aberto: grava e a reserva fica intacta", rc.status === "ok" && (await um(`select quantidade from estoque_reservas where pedido_id = $1`, [p1])) === 3, rc);
mv = await movDe();
await confirmar(p1, "venda-no-meio");
rc = await contar(30, 18, mv, id(9306));
ok("venda confirmada com o formulário aberto: responde mudou, a baixa sobrevive", rc.status === "mudou" && rc.saldo === 15 && (await saldo(A)) === 15, rc);
ok("contagem negativa é recusada", !!(await erro(() => contar(-1, 15, "0", id(9307)))));
ok("admin de outra loja é recusado", !!(await erro(() => contar(5, 15, "0", id(9308), ADM2))));
ok("cliente comum é recusado", !!(await erro(() => contar(5, 15, "0", id(9309), C1))));
ok("anon é recusado", /permission denied/.test((await erro(() => contar(5, 15, "0", id(9310), null, "anon"))) ?? ""));

// duas conexões: a venda segura a linha, a contagem espera e depois vê que mudou
await zerar(10);
mv = await movDe();
await c1.query("begin");
await c1.query(`select 1 from estoque_produtos where produto_id = $1 for update`, [A]);
await c1.query(`update estoque_produtos set saldo = saldo - 2 where produto_id = $1`, [A]);
await c2.query(`set test.uid = '${ADM1}'; set role authenticated;`);
const contagemParalela = c2.query(`select estoque_contar($1, 10, 10, $2, $3) as r`, [A, mv, id(9311)]);
ok("duas conexões: a contagem espera a venda terminar", await esperandoTrava());
await c1.query("commit");
const rp = (await contagemParalela).rows[0].r;
ok("duas conexões: ao destravar, responde mudou e não apaga a baixa", rp.status === "mudou" && rp.saldo === 8 && (await saldo(A)) === 8, rp);
await c2.query(`reset role; set test.uid = '';`);
const eRbC = await erro(() => db.exec(ler(repo + "/supabase/migrations-aplicadas/_rollback_2026-12-18_estoque_contagem.sql")));
ok("o rollback da contagem roda", eRbC === null, eRbC);

await c1.end(); await c2.end();

grupo("17. rollback");
const eRb = await erro(() => db.exec(ler(repo + "/supabase/migrations-aplicadas/_rollback_2026-12-17_estoque.sql")));
ok("o arquivo de rollback roda", eRb === null, eRb);
ok("checkout volta a ser idêntico ao de antes", (await um(`select pg_get_functiondef('_criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)'::regprocedure)`)).replaceAll("\r", "") === coreAntes.replaceAll("\r", ""));
p1 = await comprar(C1, [[A, 1]]);
await confirmar(p1);
ok("pedido e pagamento funcionam depois do rollback", (await pedido(p1)).status === "em_preparo");

console.log(`\n${passou} passaram, ${falhas.length} falharam`);
for (const f of falhas) console.log("  - " + f);
await principal.end();
process.exit(falhas.length ? 1 : 0);
