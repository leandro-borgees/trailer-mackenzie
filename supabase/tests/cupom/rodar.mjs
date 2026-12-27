// Regressão da migration 2027-01-01_cupom_fidelidade num Postgres 17 descartável.
// Uso: PG_BIN=<pasta com postgres/initdb/pg_ctl> PG_DEPS=<pasta com o pacote npm `pg`> node supabase/tests/sorteios/rodar.mjs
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
const porta = 54996;
const dados = mkdtempSync(join(tmpdir(), "cupom-pg-"));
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
  create table pedido_itens (pedido_id uuid, quantidade int, preco_no_momento numeric(10,2), preco_original numeric(10,2), produto_id uuid, opcoes jsonb);
  create table produto_tamanhos (produto_id uuid, preco numeric(10,2));
  create table produtos (id uuid primary key default gen_random_uuid(), loja_id uuid, nome text, ativo boolean default true);
  create function is_admin_da_loja(p uuid) returns boolean language sql stable as $$ select p::text = current_setting('app.loja', true) $$;
`);
await q(readFileSync(join(sup, pasta, nome), "utf8"));

let passou = 0; const falhas = [];
const ok = (n, c) => { if (c) { passou++; console.log("  passou  " + n); } else { falhas.push(n); console.log("  FALHOU  " + n); } };
const recusa = async (sql, p = []) => { try { await q(sql, p); return false; } catch { return true; } };
const ana = "11111111-1111-1111-1111-111111111111", bia = "22222222-2222-2222-2222-222222222222";
const loja = (await q("insert into lojas default values returning id"))[0].id;
await q("insert into fidelidade_regras (loja_id, ativa, ativa_desde, pedidos) values ($1, true, now() - interval '1 day', 3)", [loja]);
const novo = async (cli = ana, total = 50, itens = [[1, 50, 50]], status = "em_preparo") => {
  const id = (await q("insert into pedidos (loja_id, cliente_id, status, valor_total) values ($1,$2,$3,$4) returning id", [loja, cli, status, total]))[0].id;
  for (const [qt, preco, cheio] of itens) await q("insert into pedido_itens values ($1,$2,$3,$4)", [id, qt, preco, cheio]);
  return id;
};
const retirar = (id) => q("update pedidos set status='retirado' where id=$1", [id]);
const cupons = async (cli = ana) => q("select * from cupons where cliente_id=$1", [cli]);
const total = async (id) => Number((await q("select valor_total from pedidos where id=$1", [id]))[0].valor_total);
const aplicar = async (p, c) => Number((await q("select cupom_aplicar($1,$2) v", [p, c]))[0].v);
const solto = async (cli = ana, metodo = "pix") => { const id = await novo(cli, 50, [[1, 50, 50]], "aguardando_pagamento"); await q("update pedidos set pagamento_metodo=$2 where id=$1", [id, metodo]); return id; };

await retirar(await novo()); await retirar(await novo());
ok("2 de 3 pedidos não dão cupom", (await cupons()).length === 0);
const terceiro = await novo(); await retirar(terceiro);
ok("o 3º dá um cupom de 25", (await cupons()).length === 1 && Number((await cupons())[0].valor) === 25);
await retirar(await novo());
ok("a contagem recomeça", (await cupons()).length === 1);
await retirar(await novo(bia));
ok("outro cliente conta à parte", (await cupons(bia)).length === 0);
const c = (await cupons())[0].id;

const p1 = await solto();
ok("aplica 25", (await aplicar(p1, c)) === 25 && (await total(p1)) === 25);
ok("não aplica duas vezes no mesmo pedido", (await aplicar(p1, c)) === 0 && (await total(p1)) === 25);
const p2 = await solto();
ok("preso num pagamento aberto não vai pra outro", (await aplicar(p2, c)) === 0);
await q("select cupom_soltar($1)", [p1]);
ok("soltar devolve o total", (await total(p1)) === 50);
ok("e o cupom volta a valer", (await aplicar(p2, c)) === 25);
await q("update pedidos set criado_em = now() - interval '2 hours' where id=$1", [p2]);
const p3 = await solto();
ok("pagamento abandonado libera e o antigo volta ao valor cheio", (await aplicar(p3, c)) === 25 && (await total(p2)) === 50);
await q("update pedidos set status='cancelado' where id=$1", [p3]);
const cartao = await solto(ana, "credito");
await aplicar(cartao, c);
await q("update pedidos set criado_em = now() - interval '2 hours' where id=$1", [cartao]);
ok("cartão em análise segura o cupom", (await aplicar(await solto(), c)) === 0 && (await total(cartao)) === 25);
await q("update pedidos set status='em_preparo' where id=$1", [cartao]);
ok("pago depois: cupom gasto e total mantido", (await aplicar(await solto(), c)) === 0 && !(await q("select cupom_soltar($1) v", [cartao]))[0].v && (await total(cartao)) === 25);
await q("update cupons set pedido_id = null");
// duas conexões usando o mesmo cupom ao mesmo tempo
const x = await solto(), y = await solto();
const db2 = new pg.Client({ host: "127.0.0.1", port: porta, user: "postgres", database: "postgres" });
await db2.connect();
await q("begin");
const um = await aplicar(x, c);
const dois = db2.query("select cupom_aplicar($1,$2) v", [y, c]);
await new Promise((r) => setTimeout(r, 300));
await q("commit");
ok("concorrência: só um leva o desconto", um === 25 && Number((await dois).rows[0].v) === 0);
await db2.end();
await q("select cupom_soltar($1)", [x]);
const promo = await novo(ana, 80, [[1, 20, 40], [2, 30, 30]], "aguardando_pagamento");
ok("só os itens a preço cheio contam", (await aplicar(promo, c)) === 25 && (await total(promo)) === 55);
await q("select cupom_soltar($1)", [promo]);
const soPromo = await novo(ana, 40, [[2, 20, 40]], "aguardando_pagamento");
ok("tudo em promoção: não aplica", (await aplicar(soPromo, c)) === 0);
const pequeno = await novo(ana, 20, [[1, 20, 20]], "aguardando_pagamento");
ok("abaixo do mínimo de 30: não aplica", (await aplicar(pequeno, c)) === 0);
const daBia = await solto(bia);
ok("cupom de outro cliente não vale", (await aplicar(daBia, c)) === 0);
await q("update cupons set minimo_produtos = 0, valor = 500");
const tudo = await solto();
ok("nunca zera: sobra R$ 1", (await aplicar(tudo, c)) === 49 && (await total(tudo)) === 1);
await q("select cupom_soltar($1)", [tudo]);
await q("update cupons set expira_em = now() - interval '1 second'");
ok("vencido não vale", (await aplicar(await solto(), c)) === 0);

const como = async (papel, uid = "") => { await q("reset role"); await q(`set app.uid = '${uid}'`); await q(`set role ${papel}`); };
await q("update cupons set expira_em = now() + interval '1 day'");
await como("authenticated", ana);
ok("cliente vê o próprio cupom", (await q("select cupom_disponivel($1) v", [loja]))[0].v?.id === c);
ok("cliente não aplica direto", await recusa("select cupom_aplicar($1,$2)", [tudo, c]));
ok("cliente não cria cupom", await recusa("insert into cupons (loja_id, cliente_id, valor, expira_em) values ($1,$2,99,now())", [loja, ana]));
ok("cliente não muda a regra", (await q("update fidelidade_regras set valor = 400 returning 1")).length === 0);
await como("authenticated", bia);
ok("outro cliente não vê", (await q("select cupom_disponivel($1) v", [loja]))[0].v === null && (await q("select * from cupons")).length === 0);
await como("anon");
ok("visitante não lê", await recusa("select * from cupons"));
await q("reset role");
await q("update fidelidade_regras set ativa = false");
for (let i = 0; i < 4; i++) await retirar(await novo(bia));
ok("regra desligada não dá cupom", (await cupons(bia)).length === 0);
// ---------- cupom com código: frete grátis, brinde e primeira compra
await db.query("reset role");
for (const f of ["2027-01-06_cupom_codigo.sql", "2027-01-16_cupom_tipos.sql"]) await q(readFileSync(join(sup, "migrations-aplicadas", f), "utf8"));
const coca = (await q("insert into produtos (loja_id, nome) values ($1,'Refri') returning id", [loja]))[0].id;
const cod = (c, tipo, extra = {}) => q("insert into cupom_codigos (loja_id, codigo, tipo, valor, minimo_produtos, expira_em, produto_id, so_primeira_compra, limite_por_cliente) values ($1,$2,$3,$4,$5, now() + interval '1 day', $6,$7,9)",
  [loja, c, tipo, extra.valor ?? 0, extra.minimo ?? 0, extra.produto ?? null, extra.primeira ?? false]);
const usar = async (p, c) => Number((await q("select cupom_codigo_aplicar($1,$2) v", [p, c]))[0].v);
const entrega = async (cli, taxa, itens) => { const t = itens.reduce((s, [n, p]) => s + n * p, 0) + taxa; const id = await novo(cli, t, itens, "aguardando_pagamento"); if (taxa) await q("update pedidos set tipo_entrega='entrega', taxa_entrega=$2 where id=$1", [id, taxa]); return id; };
const cli = "33333333-3333-3333-3333-333333333333";
await cod("FRETE", "frete", { minimo: 30 });
const f1 = await entrega(cli, 8, [[2, 20, 40]]);
ok("frete grátis abate a taxa, mesmo com tudo em promoção", (await usar(f1, "frete")) === 8 && (await total(f1)) === 40);
ok("frete grátis não vale na retirada", (await usar(await entrega(cli, 0, [[1, 50, 50]]), "FRETE")) === 0);
ok("frete grátis respeita o mínimo", (await usar(await entrega(cli, 8, [[1, 20, 20]]), "FRETE")) === 0);
await cod("GANHE", "brinde", { produto: coca });
const comBrinde = await entrega(cli, 0, [[1, 50, 50]]);
await q("insert into pedido_itens values ($1, 2, 6, 6, $2)", [comBrinde, coca]);
await q("update pedidos set valor_total = 62 where id=$1", [comBrinde]);
ok("brinde abate uma unidade do produto", (await usar(comBrinde, "GANHE")) === 6 && (await total(comBrinde)) === 56);
ok("sem o produto no carrinho não há brinde", (await usar(await entrega(cli, 0, [[1, 50, 50]]), "GANHE")) === 0);
ok("brinde sem produto é recusado", await recusa("insert into cupom_codigos (loja_id, codigo, tipo, valor, expira_em) values ($1,'SEMITEM','brinde',0,now())", [loja]));
ok("cupom de valor continua exigindo valor", await recusa("insert into cupom_codigos (loja_id, codigo, tipo, valor, expira_em) values ($1,'ZERO','valor',0,now())", [loja]));
await cod("BEMVINDO", "valor", { valor: 10, primeira: true });
const novato = "44444444-4444-4444-4444-444444444444";
const primeiro = await entrega(novato, 0, [[1, 50, 50]]);
ok("primeira compra vale pra quem nunca comprou", (await usar(primeiro, "BEMVINDO")) === 10);
await q("update pedidos set status='retirado' where id=$1", [primeiro]);
ok("e não vale na segunda", (await usar(await entrega(novato, 0, [[1, 50, 50]]), "BEMVINDO")) === 0 && /primeira compra/.test((await q("select cupom_codigo_consultar($1,'BEMVINDO',$2) v", [loja, novato]))[0].v.erro));
ok("a consulta diz o produto do brinde", (await q("select cupom_codigo_consultar($1,'GANHE',$2) v", [loja, cli]))[0].v.produto_id === coca);

// ---------- brinde sem adicionais
await q(readFileSync(join(sup, "migrations-aplicadas", "2027-01-20_brinde_sem_adicionais.sql"), "utf8"));
await q("update cupom_codigos set limite_por_cliente = 9 where codigo = 'GANHE'");
const gordo = await entrega(cli, 0, [[1, 50, 50]]);
await q("insert into pedido_itens (pedido_id, quantidade, preco_no_momento, preco_original, produto_id, opcoes) values ($1, 1, 16, 16, $2, $3)", [gordo, coca, JSON.stringify([{ preco: 5, quantidade: 2 }])]);
await q("update pedidos set valor_total = 66 where id=$1", [gordo]);
ok("brinde não leva os adicionais", (await usar(gordo, "GANHE")) === 6 && (await total(gordo)) === 60);
await q("insert into produto_tamanhos values ($1, 6), ($1, 12)", [coca]);
const grande = await entrega(cli, 0, [[1, 50, 50]]);
await q("insert into pedido_itens (pedido_id, quantidade, preco_no_momento, preco_original, produto_id) values ($1, 1, 12, 12, $2)", [grande, coca]);
await q("update pedidos set valor_total = 62 where id=$1", [grande]);
ok("tamanho maior paga a diferença", (await usar(grande, "GANHE")) === 6);

// ---------- cashback
await q("create table auth.users (id uuid primary key, is_anonymous boolean)");
await q(readFileSync(join(sup, "migrations-aplicadas", "2027-01-17_cashback.sql"), "utf8"));
const dani = "55555555-5555-5555-5555-555555555555", anonimo = "66666666-6666-6666-6666-666666666666";
await q("insert into auth.users values ($1,false),($2,true)", [dani, anonimo]);
const saldo = async (cli) => Number((await q("select _cashback_saldo($1,$2) v", [loja, cli]))[0].v);
const gastar = async (p) => Number((await q("select cashback_aplicar($1) v", [p]))[0].v);
await retirar(await entrega(dani, 0, [[1, 100, 100]]));
ok("desligado não credita", (await saldo(dani)) === 0);
await q("insert into cashback_regras (loja_id, ativa, percentual) values ($1, true, 10)", [loja]);
const e1 = await entrega(dani, 8, [[2, 50, 50]]); await retirar(e1);
ok("credita 10% dos produtos, sem a taxa", (await saldo(dani)) === 10);
await q("update pedidos set status='em_preparo' where id=$1", [e1]); await retirar(e1);
ok("o mesmo pedido não credita duas vezes", (await saldo(dani)) === 10);
await retirar(await entrega(anonimo, 0, [[1, 100, 100]]));
ok("visitante sem conta não acumula", (await saldo(anonimo)) === 0);
const u1 = await entrega(dani, 0, [[1, 30, 30]]);
ok("usa o saldo inteiro", (await gastar(u1)) === 10 && (await total(u1)) === 20 && (await saldo(dani)) === 0);
ok("não aplica duas vezes", (await gastar(u1)) === 0);
ok("sem saldo não há desconto", (await gastar(await entrega(dani, 0, [[1, 30, 30]]))) === 0);
await q("select cupom_soltar($1)", [u1]);
ok("soltar o pedido devolve o saldo", (await saldo(dani)) === 10 && (await total(u1)) === 30);
const u2 = await entrega(dani, 8, [[1, 6, 6]]);
ok("só abate produtos, o resto fica de saldo", (await gastar(u2)) === 6 && (await total(u2)) === 8 && (await saldo(dani)) === 4);
await q("update pedidos set status='cancelado' where id=$1", [u2]);
ok("cancelado devolve o saldo", (await saldo(dani)) === 10);
const u3 = await entrega(dani, 0, [[1, 30, 30]]);
await q("update pedidos set pagamento_metodo='pix' where id=$1", [u3]);
await gastar(u3);
await q("update pedidos set criado_em = now() - interval '1 hour' where id=$1", [u3]);
const u4 = await entrega(dani, 0, [[1, 30, 30]]);
ok("Pix abandonado libera e volta ao valor cheio", (await gastar(u4)) === 10 && (await total(u3)) === 30);
await q("update pedidos set status='retirado' where id=$1", [u4]);
ok("credita sobre o que foi pago", (await saldo(dani)) === 2);
ok("pedido com cupom não recebe saldo junto", (await gastar(comBrinde)) === 0);
await q("set role authenticated"); await q(`set app.uid = '${dani}'`);
ok("cliente vê o próprio saldo", Number((await q("select cashback_saldo($1) v", [loja]))[0].v) === 2);
ok("cliente não se credita", await recusa("insert into cashback_creditos (pedido_id, loja_id, cliente_id, valor) values (gen_random_uuid(), $1, $2, 99)", [loja, dani]));
ok("cliente não aplica direto", await recusa("select cashback_aplicar($1)", [u3]));
await q("reset role");

// ---------- recuperação de cliente
await q("create table perfis (id uuid primary key)");
await q("insert into perfis values ($1)", [dani]);
await q(readFileSync(join(sup, "migrations-aplicadas", "2027-01-18_recuperacao.sql"), "utf8"));
ok("cupons antigos continuam sendo de fidelidade", (await q("select count(*)::int n from cupons where origem <> 'fidelidade'"))[0].n === 0);
const envio = "insert into recuperacao_envios (loja_id, cliente_id, ultimo_pedido_em) values ($1,$2,'2026-11-01')";
await q(envio, [loja, dani]);
ok("o mesmo sumiço não é avisado duas vezes", await recusa(envio, [loja, dani]));
await q("set role authenticated"); await q("set app.loja = ''");
ok("quem não é da loja não cria regra", await recusa("insert into recuperacao_regras (loja_id, ativa) values ($1, true)", [loja]));
ok("cliente não lê os envios", (await q("select * from recuperacao_envios")).length === 0);
await q(`set app.loja = '${loja}'`);
ok("a loja liga a própria regra", (await q("insert into recuperacao_regras (loja_id, ativa, dias) values ($1, true, 30) returning 1", [loja])).length === 1);
await q("reset role");

await db.end();
console.log(`\n${passou} passaram, ${falhas.length} falharam`);
process.exit(falhas.length ? 1 : 0);
