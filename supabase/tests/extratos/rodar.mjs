// Extratos e conciliação (migration 2026-12-23) num Postgres 17 descartável. Mesmas variáveis e fixture de ../estoque (ver o README de lá).
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { conciliar } from "../../../src/lib/financas/conciliacao.ts";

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

const porta = 54993;
const dados = mkdtempSync(join(tmpdir(), "extratos-pg-"));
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



const M = (n) => ler(repo + "/supabase/migrations-aplicadas/" + n);
await db.exec(M("2026-12-17_estoque.sql"));
await db.exec("set check_function_bodies = on;");
const hash = (s) => createHash("sha256").update(s).digest("hex");
const linha = (o) => ({ linha: 1, data: "2026-12-10", tipo: "repasse", valor_centavos: 51000, descricao: null, id_externo: null, repasse: null, pedido: null, previsto_para: null, bruto: {}, ...o });
const importar = (uid, loja, linhas, { origem = "ifood", nome = "x.csv", h, confirmar = true } = {}) =>
  como(uid, () => um(`select extrato_importar($1,$2,$3,$4,$5::jsonb,$6)`, [loja, origem, nome, h ?? hash(JSON.stringify(linhas)), JSON.stringify(linhas), confirmar]));
const ativas = (loja = L1) => um(`select count(*)::int from extrato_lancamentos where loja_id = $1 and desfeito_em is null`, [loja]);

grupo("1. migração");
const e = await erro(() => db.exec(M("2026-12-23_extratos_conciliacao.sql")));
ok("roda inteira sobre a réplica de produção", e === null, e);
if (e) process.exit(1);

grupo("2. permissões");
ok("anon não chama a importação", (await erro(() => como(null, () => q(`select extrato_importar($1,'ifood','a',$2,'[]'::jsonb,false)`, [L1, hash("a")]), "anon"))) !== null);
ok("admin de outra loja é recusado", /Sem acesso/.test((await erro(() => importar(ADM2, L1, [linha({})]))) ?? ""));
ok("cliente comum é recusado", (await erro(() => importar(C1, L1, [linha({})]))) !== null);
ok("origem inválida é recusada", (await erro(() => importar(ADM1, L1, [linha({})], { origem: "xyz" }))) !== null);
ok("cliente não grava direto na tabela", (await erro(() => como(ADM1, () => q(`insert into extrato_lotes (loja_id, origem, arquivo_nome, arquivo_hash, periodo_ini, periodo_fim, linhas_validas, linhas_novas, linhas_duplicadas) values ($1,'ifood','a',$2,'2026-01-01','2026-01-01',1,1,0)`, [L1, hash("z")])))) !== null);

grupo("3. prévia não grava; importação grava e preserva o original");
const ARQ = [linha({ linha: 2, tipo: "previsto", valor_centavos: 54000, repasse: "R1842", previsto_para: "2026-12-10", bruto: { valor: "540,00" } }),
  linha({ linha: 3, valor_centavos: 51000, repasse: "R1842", id_externo: "E1", bruto: { valor: "510,00" } }),
  linha({ linha: 4, tipo: "estorno", valor_centavos: -1250, id_externo: "E2", pedido: "abc" }),
  linha({ linha: 5, valor_centavos: 777, id_externo: "E3" })];
const pre = await importar(ADM1, L1, ARQ, { confirmar: false });
ok("prévia conta 4 novas, 0 duplicadas", pre.novas === 4 && pre.duplicadas === 0 && pre.confirmado === false, pre);
ok("prévia não gravou nada", (await ativas()) === 0);
const imp = await importar(ADM1, L1, ARQ);
ok("importou 4", imp.confirmado === true && (await ativas()) === 4, imp);
ok("valor original preservado (centavos e bruto)", (await um(`select bruto->>'valor' from extrato_lancamentos where id_externo='E1'`)) === "510,00" && Number(await um(`select valor_centavos from extrato_lancamentos where id_externo='E1'`)) === 51000);
ok("período do lote", (await um(`select periodo_ini::text from extrato_lotes limit 1`)) === "2026-12-10");

grupo("4. reenvio e sobreposição não duplicam");
const re = await importar(ADM1, L1, ARQ, { confirmar: false });
ok("mesmo arquivo: avisa que já foi importado e 0 novas", re.arquivo_ja_importado === true && re.novas === 0 && re.duplicadas === 4, re);
await importar(ADM1, L1, ARQ);
ok("confirmar de novo não grava", (await ativas()) === 4);
const ARQ2 = [...ARQ, linha({ linha: 6, valor_centavos: 999, id_externo: "E4", data: "2026-12-11" })];
const sob = await importar(ADM1, L1, ARQ2, { nome: "b.csv" });
ok("período sobreposto: só a linha nova entra", sob.novas === 1 && sob.duplicadas === 4 && (await ativas()) === 5, sob);

grupo("5. sem id: contagem de ocorrências");
const SS = [linha({ linha: 2, valor_centavos: 100, descricao: "Pix" }), linha({ linha: 3, valor_centavos: 100, descricao: "Pix" })];
const s1 = await importar(ADM1, L1, SS, { origem: "banco" });
ok("duas linhas iguais legítimas entram as duas, marcadas como possível duplicidade", s1.novas === 2 && s1.possiveis_duplicidades === 2, s1);
const s2 = await importar(ADM1, L1, [...SS, linha({ linha: 4, valor_centavos: 100, descricao: "Pix" })], { origem: "banco", nome: "s2.csv" });
ok("arquivo com 3 iguais quando já há 2: entra só 1", s2.novas === 1 && s2.duplicadas === 2, s2);
const s3 = await importar(ADM1, L1, SS, { origem: "banco", nome: "s3.csv" });
ok("reenvio das 2: nenhuma nova", s3.novas === 0, s3);
ok("banco tem 3 ativas", Number(await um(`select count(*) from extrato_lancamentos where origem='banco' and desfeito_em is null`)) === 3);

grupo("6. validação no servidor");
const v = await importar(ADM1, L1, [linha({ linha: 2, tipo: "xx" }), linha({ linha: 3, valor_centavos: 0 }), linha({ linha: 4, tipo: "previsto", valor_centavos: -5 }), linha({ linha: 5, id_externo: "E1", valor_centavos: 1 })], { origem: "pagbank", confirmar: false });
ok("tipo, zero, previsto negativo e id com valor diferente viram erro com linha", v.erros.length === 3 || v.erros.length === 4, v.erros);
ok("id repetido no arquivo: só a primeira vale", (await importar(ADM1, L1, [linha({ linha: 2, id_externo: "Z" }), linha({ linha: 3, id_externo: "Z" })], { origem: "pagbank", confirmar: false })).erros.length === 1);
ok("id_externo já importado com valores diferentes é conflito, não grava", (await importar(ADM1, L1, [linha({ linha: 2, id_externo: "E1", valor_centavos: 1 })], { confirmar: false, nome: "c.csv" })).erros.length === 1);
ok("limite de linhas", (await erro(() => importar(ADM1, L1, []))) !== null);

grupo("7. isolamento entre lojas e origens");
const l2 = await importar(ADM2, L2, ARQ);
ok("a mesma linha em outra loja entra normalmente", l2.novas === 4 && (await ativas(L2)) === 4, l2);
const og = await importar(ADM1, L1, [linha({ id_externo: "E1", valor_centavos: 51000 })], { origem: "pagbank", nome: "pg.csv" });
ok("mesmo id_externo em outra origem é outro lançamento", og.novas === 1, og);
ok("admin 2 não lê lançamentos da loja 1", Number(await como(ADM2, () => um(`select count(*) from extrato_lancamentos where loja_id = $1`, [L1]))) === 0);

grupo("8. concorrência: duas importações ao mesmo tempo");
const c2 = await conectar();
const ao_mesmo_tempo = async (arq) => {
  const run = async (cli, nome) => {
    await cli.query(`set test.uid='${ADM1}'; set role authenticated;`);
    return (await cli.query(`select extrato_importar($1,'mercado_pago',$2,$3,$4::jsonb,true) r`, [L1, nome, hash(nome + JSON.stringify(arq)), JSON.stringify(arq)])).rows[0].r;
  };
  return Promise.all([run(principal, "p1.csv"), run(c2, "p2.csv")]);
};
const PP = [linha({ linha: 2, id_externo: "M1", valor_centavos: 10 }), linha({ linha: 3, valor_centavos: 20, descricao: "x" }), linha({ linha: 4, valor_centavos: 20, descricao: "x" })];
const [r1, r2] = await ao_mesmo_tempo(PP);
await db.exec(`reset role; set test.uid='';`); await c2.query("reset role");
ok("duas submissões iguais: soma das novas = 3, sem duplicar", r1.novas + r2.novas === 3, [r1.novas, r2.novas]);
ok("banco tem 3 lançamentos mercado_pago", Number(await um(`select count(*) from extrato_lancamentos where origem='mercado_pago'`)) === 3);
await c2.end();

grupo("9. desfazer preserva o original");
const lote = await um(`select id from extrato_lotes where loja_id=$1 and origem='ifood' and arquivo_nome='x.csv'`, [L1]);
await como(ADM1, () => q(`select extrato_desfazer($1, 'arquivo errado')`, [lote]));
ok("lançamentos continuam gravados, mas fora dos ativos", Number(await um(`select count(*) from extrato_lancamentos where lote_id=$1`, [lote])) === 4 && Number(await um(`select count(*) from extrato_lancamentos where lote_id=$1 and desfeito_em is null`, [lote])) === 0);
ok("desfazer exige admin da loja", (await erro(() => como(ADM2, () => q(`select extrato_desfazer($1,'x y z')`, [lote])))) !== null);
const novo = await importar(ADM1, L1, ARQ, { nome: "x2.csv", confirmar: true });
ok("depois de desfeito, o mesmo conteúdo pode ser importado de novo", novo.novas === 4, novo);

grupo("10. vínculo manual e anotação");
const lanc = await um(`select id from extrato_lancamentos where id_externo='E3' and desfeito_em is null and loja_id=$1`, [L1]);
const ped = await um(`insert into pedidos (loja_id, cliente_id, valor_total) values ($1,$2,10) returning id`, [L1, C1]);
ok("vínculo sem motivo é recusado", (await erro(() => como(ADM1, () => q(`select extrato_vincular($1,$2,null,'')`, [lanc, ped])))) !== null);
await como(ADM1, () => q(`select extrato_vincular($1,$2,null,'conferi no app do iFood')`, [lanc, ped]));
ok("vínculo gravado com usuário", (await um(`select usuario_id::text from extrato_vinculos where lancamento_id=$1 and desfeito_em is null`, [lanc])) === ADM1);
const pedOutra = await um(`insert into pedidos (loja_id, cliente_id, valor_total) values ($1,$2,10) returning id`, [L2, C2]);
ok("pedido de outra loja é recusado", (await erro(() => como(ADM1, () => q(`select extrato_vincular($1,$2,null,'teste motivo')`, [lanc, pedOutra])))) !== null);
await como(ADM1, () => q(`select extrato_vincular($1,null,'R-9','troca de repasse')`, [lanc]));
ok("novo vínculo desfaz o anterior e guarda o histórico", Number(await um(`select count(*) from extrato_vinculos where lancamento_id=$1`, [lanc])) === 2 && Number(await um(`select count(*) from extrato_vinculos where lancamento_id=$1 and desfeito_em is null`, [lanc])) === 1);
await como(ADM1, () => q(`select extrato_revisar($1,'ifood|R1842','conferi com o extrato do banco')`, [L1]));
ok("anotação grava e não cria lançamento", Number(await um(`select count(*) from extrato_revisoes`)) === 1);
ok("anotação de outra loja é recusada", (await erro(() => como(ADM2, () => q(`select extrato_revisar($1,'x','nota qualquer')`, [L1])))) !== null);

grupo("11. percurso: carrinho -> pagamento (webhook simulado) -> estoque -> transação -> extrato -> conciliação");
await como(ADM1, () => q(`select estoque_ativar($1, 2)`, [A]));
const comprarA = () => um(`select _criar_pedido_core($1, $2, $3::jsonb, 'mercado_pago', 'pix')`, [C1, L1, JSON.stringify([{ produto_id: A, quantidade: 1 }])]);
const confirmarPedido = (p) => q(`select confirmar_pagamento_pedido($1, 'mp-ref-1')`, [p]);
const saldoA = async () => Number(await um(`select saldo from estoque_produtos where produto_id = $1`, [A]));
const p1 = await comprarA();
ok("antes do pagamento o saldo físico não mudou", (await saldoA()) === 2);
await confirmarPedido(p1);
await confirmarPedido(p1);
ok("webhook repetido: uma transação só e uma baixa só", Number(await um(`select count(*) from transacoes where pedido_id = $1`, [p1])) === 1 && (await saldoA()) === 1);
const tr1 = (await q(`select valor, taxa_pendente, valor_liquido from transacoes where pedido_id = $1`, [p1]))[0];
ok("taxa do Mercado Pago ainda pendente (líquido = bruto só provisório)", tr1.taxa_pendente === true && Number(tr1.valor) === 6, tr1);
const pedidosConc = async () => (await q(`select p.id, p.origem, p.pagamento_gateway, p.valor_total, g.taxa from pedidos p left join gateway_taxas g on g.pedido_id = p.id where p.loja_id = $1 and p.status <> 'aguardando_pagamento'`, [L1])).map((x) => ({ id: x.id, canal: x.origem, gateway: x.origem === "proprio" ? x.pagamento_gateway : null, valorCentavos: Math.round(Number(x.valor_total) * 100), taxaCentavos: x.taxa === null ? null : Math.round(Number(x.taxa) * 100), refs: [x.id] }));
const lancs = async () => (await q(`select id, origem, tipo, valor_centavos, data, repasse, pedido_ref, previsto_para from extrato_lancamentos where loja_id = $1 and desfeito_em is null`, [L1])).map((x) => ({ id: x.id, origem: x.origem, tipo: x.tipo, valorCentavos: Number(x.valor_centavos), data: x.data.toISOString().slice(0, 10), repasse: x.repasse, pedido: x.pedido_ref, previstoPara: x.previsto_para ? x.previsto_para.toISOString().slice(0, 10) : null }));
const so = async (origem) => (await lancs()).filter((l) => l.origem === origem && l.repasse === "MP-1");
const rM = await importar(ADM1, L1, [linha({ linha: 2, data: "2026-12-12", valor_centavos: 570, repasse: "MP-1", pedido: p1 })], { origem: "mercado_pago", nome: "mp.csv" });
ok("extrato do Mercado Pago importado", rM.confirmado === true, rM);
let [rep] = conciliar(await so("mercado_pago"), await pedidosConc(), [], "2026-12-17");
ok("taxa pendente + dinheiro no extrato: NÃO fica conciliado (dados insuficientes)", rep.status === "dados_insuficientes" && rep.esperadoCentavos === null, rep);
await q(`select registrar_taxa_gateway($1, 0.30)`, [p1]);
const tr2 = (await q(`select taxa_pendente, valor_liquido from transacoes where pedido_id = $1`, [p1]))[0];
ok("taxa chega depois: transação deixa de ser pendente, líquido 5,70", tr2.taxa_pendente === false && Number(tr2.valor_liquido) === 5.7, tr2);
[rep] = conciliar(await so("mercado_pago"), await pedidosConc(), [], "2026-12-17");
ok("com a taxa conhecida o repasse de 5,70 fecha como conciliado, esperado vindo dos pedidos", rep.status === "conciliado" && rep.esperadoFonte === "pedidos" && rep.diferencaCentavos === 0, rep);
await importar(ADM1, L1, [linha({ linha: 2, data: "2026-12-12", valor_centavos: 570, repasse: "MP-1", pedido: p1 })], { origem: "mercado_pago", nome: "mp-de-novo.csv" });
ok("reenvio do mesmo extrato (nome diferente) não duplica nem muda o resultado", (await so("mercado_pago")).length === 1);
const p2 = await comprarA();
await q(`select estoque_liberar_reserva($1)`, [p2]);
const p3 = await comprarA();
await confirmarPedido(p3);
await confirmarPedido(p2);
const t2 = (await q(`select status, estoque_pendente_em from pedidos where id = $1`, [p2]))[0];
ok("pagamento tardio com a última unidade já vendida: fica esperando o lojista, sem baixa", t2.status === "aguardando_pagamento" && !!t2.estoque_pendente_em && (await saldoA()) === 0, t2);
ok("e não entra em transações nem vira repasse esperado", Number(await um(`select count(*) from transacoes where pedido_id = $1`, [p2])) === 0 && !(await pedidosConc()).some((x) => x.id === p2));

grupo("12. duas sessões de admin da mesma loja agindo no mesmo pedido");
const pf = await um(`select _criar_pedido_core($1, $2, $3::jsonb, 'mercado_pago', 'pix')`, [C1, L1, JSON.stringify([{ produto_id: LIVRE, quantidade: 1 }])]);
await confirmarPedido(pf);
const c2s = await conectar();
const sessao = async (cli, st) => {
  try {
    await cli.query(`set test.uid = '${ADM1}'; set role authenticated;`);
    await cli.query(`select atualizar_status_pedido($1, $2)`, [pf, st]);
    return "ok";
  } catch (e) { return e.message; } finally { await cli.query(`reset role; set test.uid = '';`).catch(() => {}); }
};
const [ra, rbx] = await Promise.all([sessao(principal, "finalizado"), sessao(c2s, "finalizado")]);
const fin = await um(`select status from pedidos where id = $1`, [pf]);
ok("as duas sessões pedem 'pronto' ao mesmo tempo: estado final consistente", fin === "finalizado" && [ra, rbx].includes("ok"), [ra, rbx, fin]);
const [rc, rd] = await Promise.all([sessao(principal, "cancelado"), sessao(c2s, "retirado")]);
const fin2 = await um(`select status from pedidos where id = $1`, [pf]);
ok("cancelar e concluir ao mesmo tempo: só um vence, pedido não fica em estado misto", ["cancelado", "retirado"].includes(fin2) && [rc, rd].filter((x) => x === "ok").length >= 1, [rc, rd, fin2]);
const trf = Number(await um(`select count(*) from transacoes where pedido_id = $1`, [pf]));
ok("o pedido tem uma transação coerente com o estado final", trf === 1, trf);
await c2s.end();

grupo("13. rollback");
const rbk = await erro(() => db.exec(M("_rollback_2026-12-23_extratos_conciliacao.sql")));
ok("rollback roda e remove as tabelas", rbk === null && (await um(`select to_regclass('extrato_lotes')::text`)) === null, rbk);

grupo("14. duas contas do iFood (migration B)");
await db.exec(M("2026-12-23_extratos_conciliacao.sql"));
await db.exec(`create table if not exists loja_integracoes (id uuid primary key, loja_id uuid not null, provedor text not null)`);
const [K1, K2] = [id(901), id(902)];
await db.exec(`insert into loja_integracoes (id, loja_id, provedor) values ('${K1}','${L1}','ifood'), ('${K2}','${L1}','ifood')`);
const eB = await erro(() => db.exec(ler(repo + "/supabase/migrations-aplicadas/2026-12-26_b_extratos_por_conta.sql")));
ok("migration B aplica sobre a função viva", eB === null, eB);
const naConta = (conta, linhas, h) => como(ADM1, () => um(`select extrato_importar($1,'ifood','c.csv',$2,$3::jsonb,true,$4)`, [L1, h ?? hash(JSON.stringify(linhas)), JSON.stringify(linhas), conta]));
const iguais = [linha({ repasse: "R9", id_externo: "X1" }), linha({ linha: 2, repasse: "R9", valor_centavos: 100 })];
const x1 = await naConta(K1, iguais);
const x2 = await naConta(K2, iguais);
ok("linhas idênticas de duas contas entram nas duas (não viram duplicada)", x1.novas === 2 && x2.novas === 2, [x1, x2]);
ok("reenviar na mesma conta não duplica", (await naConta(K1, iguais)).arquivo_ja_importado === true);
ok("conta de outra loja é recusada", (await erro(() => naConta(id(999), iguais))) !== null);
ok("chamada antiga (sem conta) continua funcionando", (await importar(ADM1, L1, [linha({ repasse: "SEM", valor_centavos: 777 })])).novas === 1);
{
  const tudo = ler(repo + "/supabase/migrations-pendentes/2026-12-27_tamanhos_adicionais_99food.sql");
  const e27 = await erro(() => db.exec("set local lock_timeout = '5s';\n" + tudo.slice(tudo.indexOf("-- extrato com origem 99food"))));
  ok("parte de extrato da 2026-12-27 aplica", e27 === null, e27);
  const K9 = id(903);
  await db.exec(`insert into loja_integracoes (id, loja_id, provedor) values ('${K9}','${L1}','99food')`);
  const r99 = await como(ADM1, () => um(`select extrato_importar($1,'99food','n.csv',$2,$3::jsonb,true,$4)`, [L1, hash("n99"), JSON.stringify([linha({ repasse: "N1" })]), K9]));
  ok("extrato 99food importa na conta dela", r99.novas === 1, r99);
  const rb = ler(repo + "/supabase/migrations-pendentes/_rollback_2026-12-27_tamanhos_adicionais_99food.sql");
  const recusa = await erro(() => db.exec(rb.slice(0, rb.indexOf("delete from"))));
  ok("rollback recusa com extrato 99food importado", recusa !== null && recusa.includes("99food"), recusa);
  await db.exec("delete from extrato_lancamentos where origem='99food'; delete from extrato_lotes where origem='99food'");
  const volta = await erro(() => db.exec("set lock_timeout = '5s';\n" + rb.slice(rb.indexOf("alter table public.extrato_lotes"))));
  ok("rollback da parte de extrato aplica", volta === null, volta);
}

console.log(`\n${passou} passaram, ${falhas.length} falharam`);
if (falhas.length) console.log(falhas.join("\n"));
await principal.end();
process.exitCode = falhas.length ? 1 : 0;
