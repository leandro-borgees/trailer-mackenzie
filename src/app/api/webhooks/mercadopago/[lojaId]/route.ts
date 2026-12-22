import { NextResponse } from "next/server";
import { validarAutenticidadeWebhookMercadoPago } from "@/lib/pagamento/mercadopago";
import { getConfiguracaoPagamentoSecreta } from "@/lib/pagamento/configuracao";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { gravarTaxaMercadoPago } from "@/lib/pagamento/taxa";
import { registrarFalha } from "@/lib/saude/registrar";
import { avisarDepoisDoPagamento } from "@/lib/whatsapp/depois-do-pagamento";

interface PayloadWebhookMercadoPago {
  data?: { id?: string; external_reference?: string; status?: string };
}

// status que indicam pagamento aprovado, tanto no nível da order quanto do
// payment individual dependendo de qual a MP manda nesse evento.
const STATUS_APROVADOS = new Set(["processed", "accredited"]);

/** O Mercado Pago chama essa rota quando uma order muda de status. A loja vem
 * na própria URL (definida quando criamos a cobrança) porque é o segredo
 * DAQUELA loja que valida a assinatura — precisamos saber qual antes mesmo
 * de confiar em qualquer conteúdo do payload. Só confia no conteúdo DEPOIS
 * de validar a assinatura x-signature. */
export async function POST(request: Request, { params }: { params: Promise<{ lojaId: string }> }) {
  const { lojaId } = await params;
  const url = new URL(request.url);
  const payloadBruto = await request.text();

  let payload: PayloadWebhookMercadoPago;
  try {
    payload = JSON.parse(payloadBruto);
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const dataId = url.searchParams.get("data.id") ?? payload.data?.id ?? null;
  const secreta = await getConfiguracaoPagamentoSecreta(lojaId);
  const assinaturaValida = validarAutenticidadeWebhookMercadoPago(
    secreta.mercadoPagoWebhookSecret ?? "",
    request.headers.get("x-signature"),
    request.headers.get("x-request-id"),
    dataId,
  );
  if (!assinaturaValida) {
    return NextResponse.json({ error: "Assinatura inválida." }, { status: 401 });
  }

  const pedidoId = payload.data?.external_reference;
  const status = payload.data?.status;

  if (!pedidoId) {
    // notificação que não conseguimos correlacionar a um pedido — ignora,
    // mas responde 200 pra o Mercado Pago não ficar reenviando.
    return NextResponse.json({ ok: true, ignorado: true });
  }

  if (status && STATUS_APROVADOS.has(status)) {
    const supabase = createServiceRoleClient();
    // confere que o pedido é mesmo dessa loja antes de confirmar — defesa
    // extra contra uma URL de webhook adulterada.
    const { data: pedido } = await supabase.from("pedidos").select("loja_id").eq("id", pedidoId).maybeSingle();
    if (pedido?.loja_id !== lojaId) {
      return NextResponse.json({ error: "Pedido não pertence a essa loja." }, { status: 400 });
    }

    const { error } = await supabase.rpc("confirmar_pagamento_pedido", {
      p_id: pedidoId,
      p_referencia: payload.data?.id ?? "",
    });
    if (error) {
      console.error("webhook mercadopago: falha ao confirmar pedido", error);
      await registrarFalha({ tipo: "webhook_pagamento", lojaId, mensagem: `Mercado Pago aprovou o pagamento, mas não confirmei o pedido: ${error.message}`, detalhe: { pedidoId, gateway: "mercado_pago" } });
      return NextResponse.json({ error: "Falha ao confirmar pedido." }, { status: 500 });
    }

    // melhor esforço: lê a taxa do MP e grava em transacoes (a RPC acima já criou a linha)
    await gravarTaxaMercadoPago(secreta.mercadoPagoAccessToken, payload.data?.id ?? "", pedidoId, lojaId);
    avisarDepoisDoPagamento();
  }

  return NextResponse.json({ ok: true });
}
