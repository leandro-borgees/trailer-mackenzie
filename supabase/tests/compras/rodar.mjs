// Compras, fornecedores e lançamentos (migration 2026-12-30) num Postgres 17 descartável. Mesmas variáveis e fixture de ../estoque.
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
const dados = mkdtempSync(join(tmpdir(), "compras-pg-"));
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
const core = () => um(`select md5(pg_get_functiondef('_criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)'::regprocedure))`);
const defCore = () => um(`select pg_get_functiondef('_criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)'::regprocedure)`);

grupo("1. migrações");
for (const m of ["2026-12-17_estoque.sql", "2026-12-17_estoque_99food.sql", "2026-12-18_estoque_contagem.sql", "2026-12-19_expedicao.sql", "2026-12-20_promocoes_margem.sql", "2026-12-21_frete_margem.sql"]) await db.exec(M(m));
await db.exec("set check_function_bodies = on; grant select on produtos to authenticated;");
for (const m of ["2026-12-22_ingredientes.sql", "2026-12-22_ingredientes_checkout.sql"]) await db.exec(M(m));
const e1 = await erro(() => db.exec(M("../migrations-aplicadas/2026-12-30_compras_lancamentos.sql")));
ok("aplica sobre a réplica", e1 === null, e1);
if (e1) process.exit(1);

const rpc = async (quem, fn, args = {}, cli = principal) => {
  const ks = Object.keys(args);
  const vals = ks.map((k) => (args[k] !== null && typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k]));
  try {
    await cli.query(`set test.uid = '${quem.uid ?? ""}'; set role ${quem.role ?? "authenticated"};`);
    const r = await cli.query(`select ${fn}(${ks.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`, vals);
    return { data: r.rows[0].r, error: null };
  } catch (e) {
    return { data: null, error: { message: e.message } };
  } finally {
    await cli.query(`reset role; set test.uid = '';`).catch(() => {});
  }
};
const must = (r, o) => { if (r.error) throw new Error(o + ": " + r.error.message); return r.data; };
const A = { uid: ADM1 }, B = { uid: ADM2 }, C = { uid: C1 }, SV = { role: "service_role" }, ANON = { role: "anon" };
const sel = async (quem, sql, p = []) => {
  try {
    await db.exec(`set test.uid = '${quem.uid ?? ""}'; set role ${quem.role ?? "authenticated"};`);
    return { data: await q(sql, p), error: null };
  } catch (e) { return { data: [], error: { message: e.message } }; } finally { await db.exec(`reset role; set test.uid = '';`).catch(() => {}); }
};
const ADM = { uid: ADM1 }, OUTRO = { uid: ADM2 }, CLIENTE = { uid: C1 };
const [F, F2, CP, CP2, CP3] = [30, 31, 40, 41, 42].map(id);
const ING = must(await rpc(ADM, "ingrediente_salvar", { p_loja_id: L, p_id: null, p_nome: "Carne", p_unidade: "g", p_contagem: 100, p_minimo: 0, p_custo: 0.02 }), "ingrediente");
await q(`insert into estoque_produtos (produto_id, loja_id, saldo) values ($1, $2, 5)`, [COMBO, L]);
await sel(ADM, `insert into fornecedores (id, loja_id, nome, prazo_dias) values ($1, $2, 'Frigorífico', 3)`, [F, L]);
await sel(OUTRO, `insert into fornecedores (id, loja_id, nome) values ($1, $2, 'Outro')`, [F2, L2]);
const itens = [{ ingrediente_id: ING, unidade: "kg", quantidade: 2, custo_total: 60 }, { produto_id: COMBO, unidade: "un", quantidade: 3, custo_total: 30 }];
const salvar = (quem, extra = {}) => rpc(quem, "compra_salvar", { p_loja_id: L, p_id: CP, p_fornecedor_id: F, p_data: "2026-12-23", p_referencia: "NF 1", p_itens: itens, ...extra });
const saldo = async () => Number(await um(`select saldo from ingredientes where id = $1`, [ING]));
const saldoUn = async () => Number(await um(`select saldo from estoque_produtos where produto_id = $1`, [COMBO]));

grupo("2. rascunho");
ok("salva", (await salvar(ADM)).error === null);
ok("reenviar não duplica", (await salvar(ADM)).error === null && Number(await um(`select count(*) from compra_itens`)) === 2);
ok("rascunho não mexe no saldo", (await saldo()) === 100 && (await saldoUn()) === 5);
ok("unidade incompatível é recusada", (await salvar(ADM, { p_itens: [{ ingrediente_id: ING, unidade: "L", quantidade: 1 }] })).error !== null);
ok("produto pronto fracionado é recusado", (await salvar(ADM, { p_itens: [{ produto_id: COMBO, unidade: "un", quantidade: 1.5 }] })).error !== null);
ok("erro no item não apaga os itens salvos", Number(await um(`select count(*) from compra_itens`)) === 2);
ok("fornecedor de outra loja é recusado", (await salvar(ADM, { p_fornecedor_id: F2 })).error !== null);

grupo("3. isolamento");
ok("outra loja não salva", (await salvar(OUTRO)).error !== null);
ok("outra loja não sequestra o id", (await salvar(OUTRO, { p_loja_id: L2, p_fornecedor_id: null, p_itens: [{ produto_id: COMBO, unidade: "un", quantidade: 1 }] })).error !== null);
ok("outra loja não recebe", (await rpc(OUTRO, "compra_receber", { p_id: CP, p_atualizar_custo: true, p_vencimento: null, p_pago: false })).error !== null);
ok("cliente não recebe", (await rpc(CLIENTE, "compra_receber", { p_id: CP, p_atualizar_custo: true, p_vencimento: null, p_pago: false })).error !== null);
ok("outra loja não lê compras nem fornecedores", (await sel(OUTRO, `select * from compras`)).data.length === 0 && (await sel(OUTRO, `select * from fornecedores where loja_id = $1`, [L])).data.length === 0);
ok("anon não lê", (await sel({ role: "anon" }, `select * from lancamentos`)).error !== null);
ok("anon não chama RPC", (await rpc({ role: "anon" }, "compra_cancelar", { p_id: CP })).error !== null);
ok("admin não grava compra direto", (await sel(ADM, `update compras set status = 'recebida'`)).error !== null);

grupo("4. recebimento, inclusive simultâneo");
const c2 = await conectar(), c3 = await conectar();
const args = { p_id: CP, p_atualizar_custo: true, p_vencimento: "2026-12-30", p_pago: false };
const [r1, r2] = await Promise.all([rpc(ADM, "compra_receber", args, c2), rpc(ADM, "compra_receber", args, c3)]);
ok("as duas chamadas voltam sem erro", !r1.error && !r2.error, [r1.error, r2.error]);
ok("repetir também não faz nada", (await rpc(ADM, "compra_receber", args)).error === null);
ok("ingrediente entrou uma vez, com conversão kg → g", (await saldo()) === 2100, await saldo());
ok("produto entrou uma vez", (await saldoUn()) === 8, await saldoUn());
ok("um movimento de cada", Number(await um(`select count(*) from ingrediente_movimentos where tipo = 'entrada'`)) === 1 && Number(await um(`select count(*) from estoque_movimentos where tipo = 'entrada'`)) === 1);
ok("custo atualizado por unidade base", Number(await um(`select custo from ingredientes where id = $1`, [ING])) === 0.03);
ok("uma despesa só, com o total", (await q(`select valor::text v, pago_em from lancamentos`)).map((x) => x.v + x.pago_em).join() === "90.00null");
ok("recebida não se altera nem cancela", (await salvar(ADM)).error !== null && (await rpc(ADM, "compra_cancelar", { p_id: CP })).error !== null);

grupo("5. cancelada e sem financeiro");
await salvar(ADM, { p_id: CP2 });
await rpc(ADM, "compra_cancelar", { p_id: CP2 });
ok("cancelada não recebe", (await rpc(ADM, "compra_receber", { ...args, p_id: CP2 })).error !== null && (await saldo()) === 2100);
await salvar(ADM, { p_id: CP3 });
await rpc(ADM, "compra_receber", { p_id: CP3, p_atualizar_custo: false, p_vencimento: null, p_pago: false });
ok("sem vencimento não lança despesa; custo não muda", Number(await um(`select count(*) from lancamentos`)) === 1 && (await saldo()) === 4100);

grupo("6. lançamentos");
const ins = (quem, loja, valor = 10, compra = null) => sel(quem, `insert into lancamentos (loja_id, tipo, categoria, descricao, valor, vencimento, compra_id) values ($1,'despesa','Aluguel','x',$2,'2026-12-01',$3) returning id`, [loja, valor, compra]);
ok("admin lança", (await ins(ADM, L)).error === null);
ok("outra loja não lança aqui", (await ins(OUTRO, L)).error !== null);
ok("valor zero é recusado", (await ins(ADM, L, 0)).error !== null);
ok("não aponta compra de outra loja", (await ins(OUTRO, L2, 10, CP2)).error !== null);
ok("ninguém apaga (só cancela)", (await sel(ADM, `delete from lancamentos`)).error !== null);

grupo("7. rollback");
const e7 = await erro(() => db.exec(M("../migrations-aplicadas/_rollback_2026-12-30_compras_lancamentos.sql")));
ok("rollback roda e o saldo fica", e7 === null && (await saldo()) === 4100, e7);
ok("e a migration reaplica", (await erro(() => db.exec(M("../migrations-aplicadas/2026-12-30_compras_lancamentos.sql")))) === null);

console.log(`\n${passou} passaram, ${falhas.length} falharam`);
await c2.end(); await c3.end(); await principal.end();
process.exit(falhas.length ? 1 : 0);
