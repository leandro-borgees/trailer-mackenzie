// Pedidos pelo WhatsApp (migration pendente 2026-12-22) num Postgres 17 descartável.
// Mesmas variáveis e fixture de ../estoque (ver o README de lá). Não fala com o Supabase.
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

const porta = 54991;
const dados = mkdtempSync(join(tmpdir(), "whatsapp-pg-"));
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
const [L, L2, ADM, CLI, BOT, BURGER, OUTRO] = [1, 2, 3, 4, 5, 10, 11].map(id);

let passou = 0;
const falhas = [];
const grupo = (t) => console.log(`\n== ${t}`);
const ok = (nome, cond, obtido = "") => {
  if (cond) { passou++; console.log("  passou  " + nome); }
  else { falhas.push(nome); console.log("  FALHOU  " + nome + "  -> " + JSON.stringify(obtido)); }
};
const erro = async (f) => { try { await f(); return null; } catch (e) { return e.message; } };
const M = (n) => ler(repo + "/supabase/migrations-aplicadas/" + n);
const P = (n) => ler(repo + "/supabase/migrations-pendentes/" + n);
const assinatura = "'_criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)'::regprocedure";
const md5Nucleo = () => um(`select md5(pg_get_functiondef(${assinatura}) || pg_get_functiondef('criar_pedido(uuid,jsonb,text,text)'::regprocedure))`);

// trecho do schema de produção: cadastro e login por celular
const schema = ler(repo + "/schema-ifood-condominio.sql").replace(/\r/g, "");
const funcaoDoSchema = (nome) => {
  const i = schema.indexOf(`create or replace function ${nome}(`);
  const corpo = schema.indexOf("$$", i);
  return schema.slice(i, schema.indexOf("$$;", corpo + 2) + 3);
};

grupo("1. migrações na ordem de produção");
for (const m of ["2026-12-17_estoque.sql", "2026-12-17_estoque_99food.sql", "2026-12-18_estoque_contagem.sql", "2026-12-19_expedicao.sql",
  "2026-12-20_promocoes_margem.sql", "2026-12-21_frete_margem.sql", "2026-12-22_ingredientes.sql", "2026-12-22_ingredientes_checkout.sql"]) {
  await db.exec(M(m));
}
await db.exec("set check_function_bodies = on;");
await db.exec(`create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb)`);
await db.exec(funcaoDoSchema("handle_new_user"));
await db.exec(funcaoDoSchema("buscar_email_login"));
await db.exec(`create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user()`);
const antes = await md5Nucleo();
const eMig = await erro(() => db.exec(P("2026-12-22_whatsapp_pedidos.sql")));
ok("migration do WhatsApp aplica", eMig === null, eMig);
if (eMig) process.exit(1);
ok("o checkout do site não muda (núcleo e criar_pedido idênticos)", (await md5Nucleo()) === antes);

const cadastro = (uid, email, celular) =>
  q(`insert into auth.users values ($1, $2, $3)`, [uid, email, JSON.stringify({ nome: "Ze", sobrenome: "Silva", celular })]);
const marcador = (c) => `whatsapp-000000000000000000-${c}`;

await db.exec(`
  insert into lojas (id, slug, nome) values ('${L}','loja-teste','Teste'), ('${L2}','outra','Outra');
  insert into loja_config (loja_id, aberto, abertura_automatica) values ('${L}', true, false), ('${L2}', true, false);
  insert into produtos (id, loja_id, nome, preco) values ('${BURGER}','${L}','Burger',20), ('${OUTRO}','${L2}','Pastel',9);
`);
await cadastro(ADM, "adm@x.com", "11911111111");
await db.exec(`insert into loja_admins values ('${L}','${ADM}')`);

const receber = async (texto, { loja = L, tel = "5511999990000", wamid = randomUUID(), tipo = "text" } = {}) => {
  const r = await um(`select whatsapp_receber_mensagem($1,$2,'Maria',$3,$4,$5,null,null)`, [loja, tel, wamid, tipo, texto]);
  const msg = await um(`select id from whatsapp_mensagens where wamid = $1`, [wamid]);
  return { ...r, msg };
};
const saida = async (conversa, texto = "resumo") =>
  um(`insert into whatsapp_mensagens (loja_id, conversa_id, direcao, texto) select loja_id, id, 'saida', $2 from whatsapp_conversas where id = $1 returning id`, [conversa, texto]);
const rascunho = async (conversa, itens = [{ produto_id: BURGER, quantidade: 2 }]) => {
  await q(`update whatsapp_rascunhos set status = 'descartado' where conversa_id = $1 and status = 'aberto'`, [conversa]);
  return um(`insert into whatsapp_rascunhos (loja_id, conversa_id, itens, metodo) select loja_id, id, $2::jsonb, 'pix' from whatsapp_conversas where id = $1 returning id`, [conversa, JSON.stringify(itens)]);
};
const ler1 = async (r) => (await q(`select * from whatsapp_rascunhos where id = $1`, [r]))[0];
const cotar = (r) => um(`select whatsapp_cotar($1)`, [r]);
const apresentar = async (conversa, r) => {
  const c = await cotar(r);
  const d = await ler1(r);
  const m = await saida(conversa);
  await q(`update whatsapp_rascunhos set resumo_versao = versao, resumo_total = $2, resumo_mensagem_id = $3 where id = $1`, [r, c.total, m]);
  return { versao: d.versao, total: c.total };
};
const criar = (r, v, total, msg, cli = principal) =>
  cli.query(`select whatsapp_criar_pedido($1,$2,$3,$4) as r`, [r, v, total, msg]).then((x) => x.rows[0].r);
const contar = () => um(`select (select count(*) from pedidos)::text || '/' || (select count(*) from pedido_itens) || '/' || (select count(*) from estoque_reservas)`);

grupo("2. entrada e cliente técnico");
const m1 = await receber("oi", { wamid: "w-1" });
const m1b = await receber("oi", { wamid: "w-1" });
ok("reenvio do mesmo wamid não duplica", m1.nova === true && m1b.nova === false && (await um(`select count(*)::int from whatsapp_mensagens`)) === 1);
const C = m1.conversa_id;
await cadastro(BOT, "wa-1@clientes.exemplo", marcador(C));
await q(`update whatsapp_conversas set cliente_id = $2 where id = $1`, [C, BOT]);
ok("o telefone do WhatsApp continua livre pra cadastro no site", (await erro(() => cadastro(CLI, "maria@x.com", "5511999990000"))) === null);
ok("login por celular acha a conta real, não a técnica", (await um(`select buscar_email_login('5511999990000')`)) === "maria@x.com");
ok("texto sem dígitos no login não cai na conta técnica", (await um(`select buscar_email_login('abc')`)) === null);

grupo("3. cotação não deixa nada gravado");
await db.exec(`set test.uid = '${ADM}'; select estoque_ativar('${BURGER}', 10); set test.uid = '';`);
let r = await rascunho(C);
const c = await cotar(r);
ok("devolve total e itens do núcleo", Number(c.total) === 40 && c.itens.length === 1, c);
ok("sem pedido, item ou reserva depois", (await contar()) === "0/0/0", await contar());

grupo("4. 'sim' e 'sim' repetido");
let p = await apresentar(C, r);
ok("sem mensagem do cliente depois do resumo, recusa", (await erro(() => criar(r, p.versao, p.total, m1.msg)))?.includes("whatsapp_sem_confirmacao"));
let sim = await receber("sim");
let a = await criar(r, p.versao, p.total, sim.msg);
let b = await criar(r, p.versao, p.total, (await receber("sim")).msg);
ok("primeiro cria", a.novo === true);
ok("o repetido devolve o mesmo pedido", b.novo === false && b.pedido_id === a.pedido_id, b);
ok("um pedido só, uma reserva só", (await contar()) === "1/1/1", await contar());
const ped = (await q(`select * from pedidos where id = $1`, [a.pedido_id]))[0];
ok("origem proprio, canal whatsapp, aguardando pagamento, pix", ped.origem === "proprio" && ped.canal === "whatsapp" && ped.status === "aguardando_pagamento" && ped.pagamento_metodo === "pix", ped);
ok("telefone e nome vêm da conversa", ped.cliente_celular_externo === "5511999990000" && ped.cliente_nome_externo === "Maria" && ped.cliente_id === BOT);

grupo("5. dois 'sim' ao mesmo tempo (duas conexões)");
r = await rascunho(C);
p = await apresentar(C, r);
sim = await receber("sim");
const outra = await conectar();
const [x, y] = await Promise.all([criar(r, p.versao, p.total, sim.msg), criar(r, p.versao, p.total, sim.msg, outra)]);
await outra.end();
ok("um só pedido", x.pedido_id === y.pedido_id && [x.novo, y.novo].filter(Boolean).length === 1, [x, y]);

grupo("6. versão antiga e resumo vencido");
await db.exec(`delete from pedidos`);
r = await rascunho(C);
p = await apresentar(C, r);
await q(`update whatsapp_rascunhos set itens = $2::jsonb where id = $1`, [r, JSON.stringify([{ produto_id: BURGER, quantidade: 3 }])]);
ok("mudar o carrinho sobe a versão e apaga o resumo", (await ler1(r)).versao === p.versao + 1 && (await ler1(r)).resumo_versao === null);
ok("sim para a versão antiga é recusado", (await erro(() => criar(r, p.versao, p.total, sim.msg)))?.includes("whatsapp_rascunho_mudou"));
p = await apresentar(C, r);
await saida(C, "quer uma bebida?");
sim = await receber("sim");
ok("se o bot falou outra coisa depois do resumo, o sim não vale", (await erro(() => criar(r, p.versao, p.total, sim.msg)))?.includes("whatsapp_sem_confirmacao"));
p = await apresentar(C, r);
const foto = await receber(null, { tipo: "image" });
ok("foto nunca confirma", (await erro(() => criar(r, p.versao, p.total, foto.msg)))?.includes("whatsapp_sem_confirmacao"));
ok("nada criado", (await contar()) === "0/0/0", await contar());

grupo("7. preço mudou, loja fechada, sem estoque");
p = await apresentar(C, r);
sim = await receber("sim");
await db.exec(`update produtos set preco = 25 where id = '${BURGER}'`);
ok("total diferente aborta", (await erro(() => criar(r, p.versao, p.total, sim.msg)))?.includes("whatsapp_total_mudou"));
ok("sem pedido nem reserva sobrando", (await contar()) === "0/0/0", await contar());
ok("o rascunho segue aberto", (await ler1(r)).status === "aberto");
await db.exec(`update produtos set preco = 20 where id = '${BURGER}'; update loja_config set aberto = false where loja_id = '${L}'`);
ok("loja fechada: criar recusa", (await erro(() => criar(r, p.versao, p.total, sim.msg)))?.includes("fechada"));
ok("loja fechada: cotar recusa", (await erro(() => cotar(r)))?.includes("fechada"));
await db.exec(`update loja_config set aberto = true where loja_id = '${L}'; update estoque_produtos set saldo = 1 where produto_id = '${BURGER}'`);
const semEstoque = await erro(() => criar(r, p.versao, p.total, sim.msg));
ok("sem estoque: criar recusa", /unidades|esgotou/.test(semEstoque ?? ""), semEstoque);
ok("sem pedido nem reserva sobrando", (await contar()) === "0/0/0", await contar());
await db.exec(`update estoque_produtos set saldo = 10 where produto_id = '${BURGER}'`);

grupo("8. produto e conversa de outra loja");
const r2 = await rascunho(C, [{ produto_id: OUTRO, quantidade: 1 }]);
ok("produto de outra loja é recusado pelo núcleo", (await erro(() => cotar(r2)))?.includes("não existe mais"));
ok("rascunho não pode apontar loja diferente da conversa", !!(await erro(() => q(`insert into whatsapp_rascunhos (loja_id, conversa_id) values ($1,$2)`, [L2, C]))));
ok("só um rascunho aberto por conversa", !!(await erro(() => q(`insert into whatsapp_rascunhos (loja_id, conversa_id) values ($1,$2)`, [L, C]))));
const mesmaPessoa = await receber("oi", { loja: L2 });
ok("mesmo telefone em outra loja é outra conversa, sem cliente", mesmaPessoa.conversa_id !== C && (await um(`select cliente_id from whatsapp_conversas where id = $1`, [mesmaPessoa.conversa_id])) === null);

grupo("9. entrega");
await db.exec(`update loja_config set entrega_ativa = true, faixas_entrega = '[{"ate_km":5,"taxa":7}]', raio_max_km = 5 where loja_id = '${L}'`);
r = await rascunho(C);
await q(`update whatsapp_rascunhos set tipo_entrega = 'entrega', entrega = '{"cep":"05000000","numero":"1"}', taxa = 7, distancia = 2 where id = $1`, [r]);
p = await apresentar(C, r);
ok("total inclui a taxa", Number(p.total) === 47, p);
sim = await receber("sim");
await db.exec(`update loja_config set faixas_entrega = '[{"ate_km":5,"taxa":9}]' where loja_id = '${L}'`);
ok("taxa publicada mudou: recusa", (await erro(() => criar(r, p.versao, p.total, sim.msg)))?.includes("entrega_regra_mudou"));
await db.exec(`update loja_config set faixas_entrega = '[{"ate_km":5,"taxa":7}]' where loja_id = '${L}'`);
a = await criar(r, p.versao, p.total, sim.msg);
ok("com a taxa vigente cria a entrega", (await um(`select tipo_entrega from pedidos where id = $1`, [a.pedido_id])) === "entrega");

grupo("10. trava, limite e retenção");
const [t1, t2] = [randomUUID(), randomUUID()];
ok("trava é exclusiva", (await um(`select whatsapp_travar($1,$2,60)`, [C, t1])) === true && (await um(`select whatsapp_travar($1,$2,60)`, [C, t2])) === false);
await q(`select whatsapp_destravar($1,$2)`, [C, t2]);
ok("só o dono solta", (await um(`select whatsapp_travar($1,$2,60)`, [C, t2])) === false);
await q(`select whatsapp_destravar($1,$2)`, [C, t1]);
ok("solta e outro pega", (await um(`select whatsapp_travar($1,$2,60)`, [C, t2])) === true);
const uso = (lim, teto) => um(`select whatsapp_reservar_uso($1,'llm',$2,$3)`, [C, lim, teto]);
const u1 = await uso(2, 1000);
ok("reserva dentro do limite", u1 !== null && (await uso(2, 1000)) !== null);
ok("estourou o limite da conversa", (await uso(2, 1000)) === null);
await q(`update whatsapp_uso set tokens_entrada = 900, tokens_saida = 200 where id = $1`, [u1]);
ok("estourou o teto de tokens da loja", (await uso(100, 1000)) === null);
await db.exec(`update whatsapp_mensagens set expira_em = now() - interval '1 day' where wamid = 'w-1'`);
ok("limpeza apaga só o vencido", (await um(`select whatsapp_limpar_expirados()`)) === 1);

grupo("11. permissões");
for (const role of ["anon", "authenticated"]) {
  const tenta = async (sql) => {
    await db.exec(`set test.uid = '${role === "anon" ? "" : ADM}'; set role ${role};`);
    try { return await erro(() => q(sql)); } finally { await db.exec(`reset role; set test.uid = '';`); }
  };
  for (const t of ["whatsapp_conversas", "whatsapp_mensagens", "whatsapp_rascunhos", "whatsapp_uso"]) {
    ok(`${role} não lê ${t}`, (await tenta(`select * from ${t}`))?.includes("permission denied"));
  }
  for (const f of [`whatsapp_criar_pedido('${r}',1,1,'${r}')`, `whatsapp_cotar('${r}')`, `_whatsapp_gerar_pedido('${r}')`,
    `whatsapp_receber_mensagem('${L}','55110000000','x','z','text','oi',null,null)`, `whatsapp_reservar_uso('${C}','llm',1,1)`,
    `whatsapp_travar('${C}','${r}',1)`, `whatsapp_destravar('${C}','${r}')`, `whatsapp_limpar_expirados()`]) {
    ok(`${role} não executa ${f.split("(")[0]}`, (await tenta(`select ${f}`))?.includes("permission denied"));
  }
}

grupo("11b. caminho inteiro como service_role");
await db.exec(`update loja_config set entrega_ativa = false where loja_id = '${L}'; set role service_role`);
const eSr = await erro(async () => {
  const e1 = await receber("quero um", { tel: "5511988887777" });
  await q(`update whatsapp_conversas set cliente_id = $2 where id = $1`, [e1.conversa_id, BOT]);
  const rs = await rascunho(e1.conversa_id);
  const ps = await apresentar(e1.conversa_id, rs);
  const s = await receber("sim", { tel: "5511988887777" });
  const t = randomUUID();
  await q(`select whatsapp_travar($1,$2,10)`, [e1.conversa_id, t]);
  await q(`select whatsapp_reservar_uso($1,'llm',5,100000)`, [e1.conversa_id]);
  const feito = await criar(rs, ps.versao, ps.total, s.msg);
  if (!feito.novo) throw new Error("não criou");
  await q(`select whatsapp_destravar($1,$2)`, [e1.conversa_id, t]);
  await q(`select whatsapp_limpar_expirados()`);
});
await db.exec("reset role");
ok("service_role recebe, cota e cria", eSr === null, eSr);

grupo("12. rollback");
const eR = await erro(() => db.exec(P("_rollback_2026-12-22_whatsapp_pedidos.sql")));
ok("desfaz sem erro", eR === null, eR);
ok("núcleo igual e coluna canal removida", (await md5Nucleo()) === antes && (await um(`select count(*)::int from information_schema.columns where table_name='pedidos' and column_name='canal'`)) === 0);
ok("reaplica", (await erro(() => db.exec(P("2026-12-22_whatsapp_pedidos.sql")))) === null);

grupo("13. fase 2: aplica por cima da fase 1");
const F2 = "2026-12-23_whatsapp_fase2.sql";
const e2 = await erro(() => db.exec(P(F2)));
ok("migration da fase 2 aplica", e2 === null, e2);
if (e2) process.exit(1);
await db.exec(`delete from pedidos; update loja_config set aberto = true, entrega_ativa = false where loja_id = '${L}'`);
const novoPedido = async (tel) => {
  const e = await receber("quero", { tel });
  await q(`update whatsapp_conversas set cliente_id = $2, estado = 'bot' where id = $1`, [e.conversa_id, BOT]);
  const rs = await rascunho(e.conversa_id);
  const ps = await apresentar(e.conversa_id, rs);
  const s = await receber("sim", { tel });
  const a = await criar(rs, ps.versao, ps.total, s.msg);
  return { pedido: a.pedido_id, conversa: e.conversa_id };
};
const reservar = (p, t, cli = principal) => cli.query(`select whatsapp_reservar_cobranca($1,$2) as r`, [p, t]).then((x) => x.rows[0].r);
await db.exec(`update estoque_produtos set saldo = 50 where produto_id = '${BURGER}'`);

grupo("14. uma cobrança viva por pedido");
let np = await novoPedido("5511977770001");
const c2 = await conectar();
const par = await Promise.all([reservar(np.pedido, "pix"), reservar(np.pedido, "cartao", c2)]);
ok("duas ao mesmo tempo: uma nasce", par.filter((x) => x.acao === "nova").length === 1 && par.some((x) => x.acao === "ocupada"), par);
await c2.end();
await q(`delete from whatsapp_cobrancas`);
const n1 = await reservar(np.pedido, "pix");
await q(`update whatsapp_cobrancas set status = 'aberta', referencia = 'ORD1', qr_code = 'QR1', expira_em = now() + interval '10 minutes' where id = $1`, [n1.id]);
const re = await reservar(np.pedido, "pix");
ok("Pix aberto: mesmo código", re.acao === "reusar" && re.qr_code === "QR1", re);
const tc = await reservar(np.pedido, "cartao");
ok("cartão com Pix aberto: cancelar o Pix primeiro", tc.acao === "cancelar_pix" && tc.referencia === "ORD1", tc);
await q(`update whatsapp_cobrancas set expira_em = now() - interval '1 minute' where id = $1`, [n1.id]);
ok("Pix vencido também passa pela conferência", (await reservar(np.pedido, "pix")).acao === "cancelar_pix");
await q(`update whatsapp_cobrancas set status = 'cancelada' where id = $1`, [n1.id]);
const n2 = await reservar(np.pedido, "cartao");
ok("depois de cancelado, cartão", n2.acao === "nova" && (await um(`select pagamento_metodo from pedidos where id = $1`, [np.pedido])) === "credito", n2);
await q(`update whatsapp_cobrancas set atualizado_em = now() - interval '5 minutes' where id = $1`, [n2.id]);
ok("cartão sem resposta vira incerto e bloqueia", (await reservar(np.pedido, "pix")).acao === "ocupada" && (await um(`select status from whatsapp_cobrancas where id = $1`, [n2.id])) === "incerta");
await q(`update whatsapp_cobrancas set status = 'em_analise', referencia = 'ORD2' where id = $1`, [n2.id]);
const an = await reservar(np.pedido, "cartao");
ok("em análise devolve o que consultar", an.acao === "ocupada" && an.id === n2.id && an.status === "em_analise" && an.referencia === "ORD2", an);
await q(`update whatsapp_cobrancas set status = 'recusada' where id = $1`, [n2.id]);
ok("recusado libera outra tentativa", (await reservar(np.pedido, "cartao")).acao === "nova");
await q(`delete from whatsapp_cobrancas`);
await q(`update pedidos set estoque_pendente_em = now() where id = $1`, [np.pedido]);
ok("pago sem estoque não se cobra de novo", (await reservar(np.pedido, "pix")).acao === "paga");
await q(`update pedidos set estoque_pendente_em = null, criado_em = now() - interval '2 hours' where id = $1`, [np.pedido]);
ok("pedido velho não se cobra", (await reservar(np.pedido, "pix")).acao === "indisponivel");
await q(`update pedidos set criado_em = now() where id = $1`, [np.pedido]);

grupo("15. aviso de pagamento");
ok("sem aviso antes de pagar", (await um(`select count(*)::int from whatsapp_avisos`)) === 0);
await db.exec(`set role service_role`);
const eConf = await erro(() => q(`select confirmar_pagamento_pedido($1,'ORD1')`, [np.pedido]));
await db.exec(`reset role`);
ok("confirmar enfileira o aviso", eConf === null && (await um(`select status from pedidos where id = $1`, [np.pedido])) === "em_preparo" && (await um(`select count(*)::int from whatsapp_avisos`)) === 1, eConf);
ok("pago não se cobra", (await reservar(np.pedido, "cartao")).acao === "paga");
await q(`select confirmar_pagamento_pedido($1,'ORD1')`, [np.pedido]);
ok("webhook repetido não duplica", (await um(`select count(*)::int from whatsapp_avisos`)) === 1);
const lote = await um(`select whatsapp_reivindicar_avisos(10)`);
ok("reivindica com telefone e conversa", lote.length === 1 && lote[0].telefone === "5511977770001" && lote[0].conversa_id === np.conversa, lote);
ok("não entrega o mesmo duas vezes", (await um(`select whatsapp_reivindicar_avisos(10)`)).length === 0);
await q(`update whatsapp_avisos set atualizado_em = now() - interval '10 minutes'`);
ok("enviando abandonado vira incerto, sem reenvio", (await um(`select whatsapp_reivindicar_avisos(10)`)).length === 0 && (await um(`select status from whatsapp_avisos`)) === "incerto");

grupo("16. gatilho: lojista autenticado e falha não bloqueia");
np = await novoPedido("5511977770002");
await db.exec(`grant select, update on pedidos to authenticated; set test.uid = '${ADM}'; set role authenticated`);
const eAut = await erro(() => q(`update pedidos set status = 'em_preparo' where id = $1`, [np.pedido]));
await db.exec(`reset role; set test.uid = ''`);
ok("update de authenticated enfileira", eAut === null && (await um(`select count(*)::int from whatsapp_avisos where pedido_id = $1`, [np.pedido])) === 1, eAut);
np = await novoPedido("5511977770003");
await db.exec(`alter table whatsapp_avisos add constraint quebra check (false) not valid`);
await q(`select confirmar_pagamento_pedido($1,'X')`, [np.pedido]);
ok("fila quebrada não impede a confirmação", (await um(`select status from pedidos where id = $1`, [np.pedido])) === "em_preparo");
await db.exec(`alter table whatsapp_avisos drop constraint quebra`);

grupo("17. eco, assumir e devolver");
await q(`select whatsapp_registrar_eco($1,'5511966660000','eco-1','text','oi da loja')`, [L]);
await q(`select whatsapp_registrar_eco($1,'5511966660000','eco-1','text','oi da loja')`, [L]);
const conv = (await q(`select * from whatsapp_conversas where telefone = '5511966660000'`))[0];
ok("eco passa pra humano sem duplicar", conv.estado === "humano" && (await um(`select count(*)::int from whatsapp_mensagens where conversa_id = $1`, [conv.id])) === 1);
await receber("e aí", { tel: "5511966660000" });
ok("outra loja não mexe", (await um(`select whatsapp_definir_atendimento($1,$2,false)`, [L2, conv.id])) === false);
await q(`select whatsapp_definir_atendimento($1,$2,false)`, [L, conv.id]);
ok("devolver limpa as pendentes", (await um(`select estado from whatsapp_conversas where id = $1`, [conv.id])) === "bot" && (await um(`select count(*)::int from whatsapp_mensagens where conversa_id = $1 and direcao = 'entrada' and processada_em is null`, [conv.id])) === 0);

grupo("18. permissões da fase 2");
for (const role of ["anon", "authenticated"]) {
  const tenta = async (sql) => {
    await db.exec(`set role ${role}`);
    try { return await erro(() => q(sql)); } finally { await db.exec(`reset role`); }
  };
  for (const t of ["whatsapp_numeros", "whatsapp_numeros_secretos", "whatsapp_cobrancas", "whatsapp_avisos"]) {
    ok(`${role} não lê ${t}`, (await tenta(`select * from ${t}`))?.includes("permission denied"));
  }
  for (const f of [`whatsapp_reservar_cobranca('${L}','pix')`, `whatsapp_reivindicar_avisos(1)`, `whatsapp_registrar_eco('${L}','1','2','text','x')`, `whatsapp_definir_atendimento('${L}','${L}',true)`]) {
    ok(`${role} não executa ${f.split("(")[0]}`, (await tenta(`select ${f}`))?.includes("permission denied"));
  }
}

grupo("19. rollback da fase 2");
const eR2 = await erro(() => db.exec(P("_rollback_" + F2)));
ok("desfaz sem erro", eR2 === null && (await um(`select to_regclass('whatsapp_cobrancas')`)) === null, eR2);
ok("reaplica", (await erro(() => db.exec(P(F2)))) === null);
ok("checkout do site segue idêntico", (await md5Nucleo()) === antes);

console.log(`\n${passou} passaram, ${falhas.length} falharam`);
await principal.end();
process.exit(falhas.length ? 1 : 0);
