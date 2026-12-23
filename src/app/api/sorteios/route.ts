import { randomInt } from "node:crypto";
import { NextResponse } from "next/server";
import { adminDaRota } from "@/lib/loja/admin-da-rota";
import { modoDemo } from "@/lib/mock/demo/modo";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { pedidosDoPeriodo } from "@/lib/sorteio/dados";
import { donoDaChance, participantes, totalChances, type ModoChance } from "@/lib/sorteio/regras";

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const erro = (status: number, error: string) => NextResponse.json({ error }, { status });
const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);

export async function POST(req: Request) {
  const corpo = await req.json().catch(() => null);
  if (!corpo) return erro(400, "Pedido inválido.");

  let lojaId = "mock";
  let userId: string | null = null;
  if (!modoDemo) {
    const acesso = await adminDaRota(corpo.slug);
    if ("erro" in acesso) return acesso.erro;
    ({ lojaId, userId } = acesso);
  }

  if (corpo.acao === "entregue") {
    if (modoDemo || typeof corpo.id !== "string") return erro(400, "Indisponível.");
    const { error } = await createServiceRoleClient().from("sorteios").update({ entregue_em: new Date().toISOString() }).eq("id", corpo.id).eq("loja_id", lojaId).is("entregue_em", null);
    return error ? erro(500, "Não consegui gravar.") : NextResponse.json({ ok: true });
  }

  const { inicio, fim } = corpo;
  const modo = corpo.modo as ModoChance;
  if (!DATA.test(inicio) || !DATA.test(fim) || fim < inicio) return erro(400, "Confira as datas.");
  if (!["cliente", "pedido", "valor"].includes(modo)) return erro(400, "Escolha como as chances contam.");
  const regras = { modo, pedidoMinimo: numero(corpo.pedidoMinimo), valorPorChance: numero(corpo.valorPorChance) };
  if (modo === "valor" && regras.valorPorChance < 1) return erro(400, "Informe o valor de cada chance.");

  const lista = participantes(await pedidosDoPeriodo(lojaId, inicio, fim), regras);
  const total = totalChances(lista);
  if (corpo.acao === "previa") return NextResponse.json({ participantes: lista.length, chances: total });
  if (corpo.acao !== "sortear") return erro(400, "Ação inválida.");

  const premio = typeof corpo.premio === "string" ? corpo.premio.trim().slice(0, 120) : "";
  if (premio.length < 2) return erro(400, "Diga qual é o prêmio.");
  if (corpo.ciente !== true) return erro(400, "Confirme o aviso sobre a autorização.");
  if (typeof corpo.chave !== "string" || !UUID.test(corpo.chave)) return erro(400, "Recarregue a tela e tente de novo.");
  if (total === 0) return erro(409, "Ninguém se encaixa nas regras nesse período.");

  // sorteio no servidor, com gerador criptográfico
  const sorteado = randomInt(1, total + 1);
  const ganhador = donoDaChance(lista, sorteado)!;

  if (modoDemo) {
    const demo = (await import("@/lib/mock/demo/gestao")).demoClientes.find((c) => c.cliente_id === ganhador.clienteId);
    return NextResponse.json({ sorteio: { id: corpo.chave, premio, inicio, fim, participantes: lista.length, total_chances: total, numero_sorteado: sorteado, ganhador_nome: demo?.nome ?? "Cliente", ganhador_celular: demo?.celular ?? null, autorizacao: null, entregue_em: null, criado_em: new Date().toISOString() } });
  }

  const admin = createServiceRoleClient();
  const { data: perfil } = await admin.from("perfis").select("nome, sobrenome, celular").eq("id", ganhador.clienteId).maybeSingle();
  const colunas = "id, premio, inicio, fim, participantes, total_chances, numero_sorteado, ganhador_nome, ganhador_celular, autorizacao, entregue_em, criado_em";
  const resposta = (s: { participantes: unknown }) => NextResponse.json({ sorteio: { ...s, participantes: (s.participantes as unknown[]).length } });
  const { data, error } = await admin
    .from("sorteios")
    .insert({
      loja_id: lojaId,
      chave: corpo.chave,
      premio,
      inicio,
      fim,
      regras,
      autorizacao: typeof corpo.autorizacao === "string" ? corpo.autorizacao.trim().slice(0, 60) || null : null,
      participantes: lista,
      total_chances: total,
      numero_sorteado: sorteado,
      ganhador_id: ganhador.clienteId,
      ganhador_nome: perfil ? `${perfil.nome} ${perfil.sobrenome ?? ""}`.trim() : "Cliente",
      ganhador_celular: perfil?.celular ?? null,
      criado_por: userId,
    })
    .select(colunas)
    .single();
  if (!error) return resposta(data);
  // clique duplo ou reenvio: a mesma chave devolve o resultado que já saiu, sem sortear de novo
  if (error.code === "23505") {
    const { data: ja } = await admin.from("sorteios").select(colunas).eq("loja_id", lojaId).eq("chave", corpo.chave).single();
    if (ja) return resposta(ja);
  }
  console.error("sorteios:", error.message);
  return erro(503, "O sorteio ainda não está ligado no banco.");
}
