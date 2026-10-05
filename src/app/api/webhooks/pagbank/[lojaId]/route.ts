import { NextResponse } from "next/server";
import { validarAutenticidadeWebhookPagBank } from "@/lib/pagamento/pagbank";
import { getConfiguracaoPagamentoSecreta } from "@/lib/pagamento/configuracao";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { registrarFalha } from "@/lib/saude/registrar";

interface ChargeWebhook {
  id?: string;
  reference_id?: string;
  status?: string;
}

interface PayloadWebhookPagBank {
  id?: string;
  reference_id?: string;
  status?: string;
  charges?: ChargeWebhook[];
}

/** O PagBank chama essa rota quando o status de um pagamento muda. A loja vem
 * na própria URL (definida quando criamos a cobrança) porque é o segredo
 * DAQUELA loja que valida a assinatura. A gente só confia no status DEPOIS
 * de validar a assinatura — nunca antes. */
export async function POST(request: Request, { params }: { params: Promise<{ lojaId: string }> }) {
  const { lojaId } = await params;
  const payloadBruto = await request.text();
  const assinatura = request.headers.get("x-authenticity-token");
  const secreta = await getConfiguracaoPagamentoSecreta(lojaId);

  if (!validarAutenticidadeWebhookPagBank(secreta.pagbankToken ?? "", payloadBruto, assinatura)) {
    return NextResponse.json({ error: "Assinatura inválida." }, { status: 401 });
  }

  let payload: PayloadWebhookPagBank;
  try {
    payload = JSON.parse(payloadBruto);
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const charge = payload.charges?.[0];
  const status = charge?.status ?? payload.status;
  // reference_id foi setado como o id do nosso pedido tanto no order quanto
  // no charge, na hora de criar a cobrança — ver src/lib/pagamento/pagbank.ts.
  const pedidoId = charge?.reference_id ?? payload.reference_id;
  const referenciaGateway = charge?.id ?? payload.id ?? "";

  if (!pedidoId) {
    // notificação que não conseguimos correlacionar a um pedido — ignora,
    // mas responde 200 pra o PagBank não ficar reenviando.
    return NextResponse.json({ ok: true, ignorado: true });
  }

  if (status === "PAID") {
    const supabase = createServiceRoleClient();
    // confere que o pedido é mesmo dessa loja antes de confirmar — defesa
    // extra contra uma URL de webhook adulterada.
    const { data: pedido } = await supabase.from("pedidos").select("loja_id").eq("id", pedidoId).maybeSingle();
    if (pedido?.loja_id !== lojaId) {
      return NextResponse.json({ error: "Pedido não pertence a essa loja." }, { status: 400 });
    }

    const { error } = await supabase.rpc("confirmar_pagamento_pedido", {
      p_id: pedidoId,
      p_referencia: referenciaGateway,
    });
    if (error) {
      console.error("webhook pagbank: falha ao confirmar pedido", error);
      await registrarFalha({ tipo: "webhook_pagamento", lojaId, mensagem: `PagBank aprovou o pagamento, mas não confirmei o pedido: ${error.message}`, detalhe: { pedidoId, gateway: "pagbank" } });
      return NextResponse.json({ error: "Falha ao confirmar pedido." }, { status: 500 });
    }
  }

  return NextResponse.json({ ok: true });
}
