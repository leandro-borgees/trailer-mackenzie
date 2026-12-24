import { NextResponse } from "next/server";
import { validarAutenticidadeWebhookMercadoPago } from "@/lib/pagamento/mercadopago";
import { getConfiguracaoPagamentoSecreta } from "@/lib/pagamento/configuracao";
import { consultarMercadoPago } from "@/lib/pagamento/mp-conexao";
import { lerOrderAprovada, valorConfere } from "@/lib/pagamento/mp-oauth";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { gravarTaxaMercadoPago } from "@/lib/pagamento/taxa";
import { registrarFalha } from "@/lib/saude/registrar";
import { avisarDepoisDoPagamento } from "@/lib/whatsapp/depois-do-pagamento";

interface PayloadWebhookMercadoPago {
  data?: { id?: string; status?: string };
}

/** Webhook antigo (um por loja, para quem colou o token). A assinatura só prova que o aviso veio do Mercado Pago:
 * status, valor e pedido saem da order consultada na API. */
export async function POST(request: Request, { params }: { params: Promise<{ lojaId: string }> }) {
  const { lojaId } = await params;
  const url = new URL(request.url);

  let payload: PayloadWebhookMercadoPago;
  try {
    payload = JSON.parse(await request.text());
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const doCorpo = payload.data?.id ?? null;
  const dataId = url.searchParams.get("data.id") ?? doCorpo;
  const secreta = await getConfiguracaoPagamentoSecreta(lojaId);
  const assinaturaValida = validarAutenticidadeWebhookMercadoPago(
    secreta.mercadoPagoWebhookSecret ?? "",
    request.headers.get("x-signature"),
    request.headers.get("x-request-id"),
    dataId,
  );
  if (!assinaturaValida || !dataId) {
    return NextResponse.json({ error: "Assinatura inválida." }, { status: 401 });
  }
  // o id na URL pode vir em minúsculas; o do corpo vale se for o mesmo
  const orderId = doCorpo?.toLowerCase() === dataId.toLowerCase() ? doCorpo : dataId;

  const supabase = createServiceRoleClient();
  // loja que conectou a conta depois: um Pix antigo ainda é da conta do token colado
  const { data: colado } = await supabase.from("configuracoes_pagamento_secretas").select("mercadopago_access_token").eq("loja_id", lojaId).maybeSingle();
  const tokens = [...new Set([secreta.mercadoPagoAccessToken, colado?.mercadopago_access_token as string | null | undefined].filter((t): t is string => !!t))];

  let order: unknown = null;
  let token: string | null = null;
  let temporario = tokens.length === 0;
  for (const t of tokens) {
    const r = await consultarMercadoPago(t, `/v1/orders/${encodeURIComponent(orderId)}`).catch(() => null);
    if (r?.dados) {
      order = r.dados;
      token = t;
      break;
    }
    if (!r || (r.status !== 404 && r.status !== 400)) temporario = true;
  }
  if (!order) {
    if (temporario) return NextResponse.json({ error: "Tente de novo." }, { status: 500 });
    if (payload.data?.status === "processed") {
      await registrarFalha({ tipo: "webhook_pagamento", lojaId, mensagem: "Aviso de pagamento aprovado que a conta da loja não reconhece.", detalhe: { orderId } });
    }
    return NextResponse.json({ ok: true, ignorado: true });
  }

  const aprovada = lerOrderAprovada(order, orderId);
  if (!aprovada) return NextResponse.json({ ok: true, ignorado: true });

  const { data: pedido, error: erroPedido } = await supabase.from("pedidos").select("loja_id, valor_total, status").eq("id", aprovada.pedidoId).maybeSingle();
  if (erroPedido) return NextResponse.json({ error: "Tente de novo." }, { status: 500 });
  // defesa extra contra uma URL de webhook adulterada
  if (pedido?.loja_id !== lojaId) {
    return NextResponse.json({ error: "Pedido não pertence a essa loja." }, { status: 400 });
  }

  const detalhe = { pedidoId: aprovada.pedidoId, gateway: "mercado_pago" };
  if (!valorConfere(aprovada.totalCentavos, pedido.valor_total)) {
    await registrarFalha({ tipo: "webhook_pagamento", lojaId, mensagem: "Valor pago no Mercado Pago difere do pedido; não confirmei.", detalhe });
    return NextResponse.json({ ok: true, ignorado: true });
  }
  if (pedido.status === "cancelado") {
    await registrarFalha({ tipo: "webhook_pagamento", lojaId, mensagem: "Pagamento aprovado de um pedido já cancelado: devolva o valor no Mercado Pago.", detalhe });
    return NextResponse.json({ ok: true, ignorado: true });
  }

  const { error } = await supabase.rpc("confirmar_pagamento_pedido", { p_id: aprovada.pedidoId, p_referencia: orderId });
  if (error) {
    console.error("webhook mercadopago: falha ao confirmar pedido", error);
    await registrarFalha({ tipo: "webhook_pagamento", lojaId, mensagem: `Mercado Pago aprovou o pagamento, mas não confirmei o pedido: ${error.message}`, detalhe });
    return NextResponse.json({ error: "Falha ao confirmar pedido." }, { status: 500 });
  }

  // melhor esforço: lê a taxa do MP e grava em transacoes (a RPC acima já criou a linha)
  await gravarTaxaMercadoPago(token, orderId, aprovada.pedidoId, lojaId);
  avisarDepoisDoPagamento();
  return NextResponse.json({ ok: true });
}
