// Promoções com margem (migration 2026-12-20) num Postgres 17 descartável. Mesmas variáveis e fixture de ../estoque (ver o README de lá).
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
const dir = join(aqui, "..", "estoque", "fixture");
const repo = join(aqui, "..", "..", "..");
const ler = (p) => readFileSync(p, "utf8");

const porta = 54995;
const dados = mkdtempSync(join(tmpdir(), "promocoes-pg-"));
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


import { precoComDescontoCentavos } from "../../../src/lib/promocoes/preco.ts";
const M = (n) => ler(repo + "/supabase/migrations-aplicadas/" + n);
await db.exec(M("2026-12-17_estoque.sql"));
await db.exec("set check_function_bodies = on; grant select on produtos to authenticated; grant select, insert, update, delete on promocoes to authenticated;");
const core = () => um(`select md5(pg_get_functiondef('_criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)'::regprocedure))`);
const resultados = (uid = ADM1, loja = L1) => como(uid, () => um(`select promocao_resultados($1, now() - interval '1 day', now() + interval '1 day')`, [loja]));
const preco = async (ped) => Number(await um(`select preco_no_momento from pedido_itens where pedido_id = $1`, [ped]));
await q(`update produtos set preco = 32 where id = $1`, [B]);

grupo("1. migração");
const antes = await core();
const e = await erro(() => db.exec(M("2026-12-20_promocoes_margem.sql")));
ok("roda inteira sobre a réplica de produção", e === null, e);
if (e) process.exit(1);
ok("o checkout não foi alterado", (await core()) === antes);

grupo("2. arredondamento igual ao do checkout");
const linhas = await q(`select c, p, (round((c/100.0)::numeric(10,2) * (1 - (p/100.0)::numeric(5,2) / 100), 2) * 100)::int as r
  from unnest(array(select generate_series(1, 1500)) || array[1015,1990,2599,3200,4999,9999,12345]) c,
       unnest(array[1,25,50,100,250,333,500,750,999,1000,1250,1500,1750,2000,2500,3000,3333,4550,5000,6667,7500,9000]) p`);
const dif = linhas.filter((l) => precoComDescontoCentavos(l.c, l.p / 100) !== l.r);
ok(`${linhas.length} combinações de preço e percentual iguais ao Postgres`, dif.length === 0, dif.slice(0, 5));

grupo("3. rascunho não muda o preço cobrado");
await como(ADM1, () => q(`insert into promocao_rascunhos (loja_id, produto_id, nome, dados) values ($1, $2, 'Teste', '{"percentual":12.5}')`, [L1, B]));
let ped = await comprar(C1, [[B, 1]]);
ok("checkout continua cobrando 32", (await preco(ped)) === 32);
ok("e não cria vínculo com promoção", (await um(`select count(*)::int from pedido_item_promocoes`)) === 0);

grupo("4. venda com promoção");
await como(ADM1, () => q(`insert into produto_custos (produto_id, loja_id, insumos, embalagem) values ($1, $2, 18.5, 1.5)`, [B, L1]));
const promo = await como(ADM1, () => um(`insert into promocoes (loja_id, nome, percentual, escopo, produto_id) values ($1, 'X-Bacon 28', 12.5, 'produto', $2) returning id`, [L1, B]));
await q(`insert into promocoes (loja_id, nome, percentual, escopo, produto_id) values ($1, 'Menor', 5, 'produto', $2)`, [L1, B]);
const v1 = await comprar(C1, [[B, 3]]);
ok("cobra 28", (await preco(v1)) === 28);
let l = (await q(`select * from pedido_item_promocoes where pedido_id = $1`, [v1]))[0];
ok("vincula à promoção de maior desconto", l?.promocao_id === promo && l.promocao_nome === "X-Bacon 28", l);
ok("guarda o custo cadastrado na hora (20)", Number(l.custo_unitario) === 20);
ok("antes de pagar não aparece em resultados", (await resultados()).grupos.length === 0);
await confirmar(v1, "v1");
let g = (await resultados()).grupos[0];
ok("pago: 3 unidades, receita 84, desconto 12", g.unidades == 3 && Number(g.receita) === 84 && Number(g.desconto) === 12, g);
ok("custo 60 nas 3 unidades", g.unidades_com_custo == 3 && Number(g.custo) === 60, g);
ok("taxa do MP ainda aguardando conciliação", g.unidades_taxa_aguardando == 3 && g.unidades_sem_taxa == 3, g);
await q(`select registrar_taxa_gateway($1, 0.84)`, [v1]);
g = (await resultados()).grupos[0];
ok("com a taxa registrada: 0,84 rateada no item", Number(g.taxa) === 0.84 && g.unidades_sem_taxa == 0 && g.unidades_taxa_aguardando == 0, g);
await confirmar(v1, "v1");
ok("webhook repetido não duplica", (await resultados()).grupos[0].unidades == 3);

grupo("5. cancelamento e estorno");
const v2 = await comprar(C2, [[B, 2]]);
await confirmar(v2, "v2");
ok("segunda venda soma (5)", (await resultados()).grupos[0].unidades == 5);
await como(ADM1, () => q(`select atualizar_status_pedido($1, 'cancelado')`, [v2]));
g = (await resultados()).grupos[0];
ok("cancelada sai das unidades e aparece separada", g.unidades == 3 && g.unidades_canceladas == 2 && g.pedidos_cancelados == 1, g);
await q(`update pedidos set estorno_pendente_em = now() where id = $1`, [v2]);
ok("estorno pendente contado uma vez", (await resultados()).grupos[0].estornos_pendentes == 1);
await como(ADM1, () => q(`select estoque_confirmar_estorno($1)`, [v2]));
g = (await resultados()).grupos[0];
ok("estorno feito não desconta de novo", g.estornos_feitos == 1 && g.estornos_pendentes == 0 && g.unidades == 3 && Number(g.receita) === 84, g);

grupo("6. histórico imutável");
await q(`update produtos set preco = 40 where id = $1`, [B]);
await q(`update produto_custos set insumos = 99 where produto_id = $1`, [B]);
await q(`update promocoes set percentual = 50, nome = 'Outra coisa' where id = $1`, [promo]);
g = (await resultados()).grupos[0];
ok("mudar preço, custo e promoção não muda a venda", g.promocao_nome === "X-Bacon 28" && Number(g.percentual) === 12.5 && Number(g.receita) === 84 && Number(g.custo) === 60, g);
const eDel = await erro(() => como(ADM1, () => q(`delete from promocoes where loja_id = $1`, [L1])));
ok("dá pra excluir a promoção que já vendeu", eDel === null, eDel);
ok("e o resultado continua lá", (await resultados()).grupos[0]?.promocao_nome === "X-Bacon 28");

grupo("7. custo ausente");
await q(`insert into promocoes (loja_id, nome, percentual, escopo, produto_id) values ($1, 'Agua', 25, 'produto', $2)`, [L1, LIVRE]);
const v3 = await comprar(C1, [[LIVRE, 4]]);
await confirmar(v3, "v3");
g = (await resultados()).grupos.find((x) => x.promocao_nome === "Agua");
ok("sem custo cadastrado: unidades contam, cobertura zero", g.unidades == 4 && g.unidades_com_custo == 0 && Number(g.receita_com_custo) === 0, g);

grupo("8. o vínculo nunca derruba o checkout");
await db.exec(`alter table pedido_item_promocoes add constraint quebra check (false) not valid`);
const v4 = await erro(() => comprar(C1, [[LIVRE, 1]]));
ok("com o registro falhando, a venda passa", v4 === null, v4);
await db.exec(`alter table pedido_item_promocoes drop constraint quebra`);
let sv = (await resultados()).sem_vinculo;
await confirmar(await um(`select id from pedidos order by criado_em desc limit 1`), "v4");
sv = (await resultados()).sem_vinculo;
ok("venda com desconto sem vínculo aparece como limitação", sv.com_desconto == 1, sv);

grupo("9. isolamento e permissões");
ok("admin de outra loja não lê resultados", !!(await erro(() => resultados(ADM2, L1))));
ok("cliente não lê resultados", !!(await erro(() => resultados(C1, L1))));
ok("anônimo não lê resultados", !!(await erro(() => como(null, () => q(`select promocao_resultados($1, now(), now())`, [L1]), "anon"))));
ok("cliente não vê o custo da venda", (await como(C1, () => q(`select * from pedido_item_promocoes`))).length === 0);
ok("cliente não vê custos nem rascunhos", (await como(C1, () => q(`select * from produto_custos`))).length === 0 && (await como(C1, () => q(`select * from promocao_rascunhos`))).length === 0);
ok("outra loja não vê rascunhos", (await como(ADM2, () => q(`select * from promocao_rascunhos`))).length === 0);
ok("admin não grava custo em produto de outra loja", !!(await erro(() => como(ADM2, () => q(`insert into produto_custos (produto_id, loja_id, insumos) values ($1, $2, 1)`, [A, L2])))));
ok("admin não grava rascunho em produto de outra loja", !!(await erro(() => como(ADM2, () => q(`insert into promocao_rascunhos (loja_id, produto_id, nome, dados) values ($1, $2, 'x', '{}')`, [L2, A])))));
ok("comparativo de outra loja é recusado", !!(await erro(() => como(ADM2, () => q(`select promocao_comparativo($1, $2, now() - interval '7 days', now())`, [L1, B])))));

grupo("10. comparativo");
let c = await como(ADM1, () => um(`select promocao_comparativo($1, $2, now() - interval '1 day', now() + interval '1 day')`, [L1, B]));
ok("período atual: 3 unidades; faixa anterior: 0", c.atual.unidades == 3 && c.anterior.unidades == 0, c);
ok("a faixa anterior começa 7 dias antes (mesmos dias da semana)", new Date(c.atual.de) - new Date(c.anterior.de) === 7 * 864e5, c);

grupo("11. rollback");
const er = await erro(() => db.exec(M("_rollback_2026-12-20_promocoes_margem.sql")));
ok("o rollback roda", er === null, er);
ok("checkout funciona depois dele", (await erro(() => comprar(C1, [[LIVRE, 1]]))) === null);

console.log(`\n${passou} passaram, ${falhas.length} falharam`);
await principal.end();
process.exit(falhas.length ? 1 : 0);
