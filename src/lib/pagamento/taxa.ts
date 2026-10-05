import { createServiceRoleClient } from "@/lib/supabase/service-role";

/** Soma os `fee_details[].amount` que o Mercado Pago devolve por pagamento (formato da API de Payments;
 * a de Orders pode repetir o mesmo bloco). Procura em qualquer nível, sem depender de caminho fixo.
 * Retorna null se não achar nenhum — nunca chuta um valor. */
export function somarTaxasMercadoPago(resposta: unknown): number | null {
  let total = 0;
  let achou = false;
  const visitar = (no: unknown) => {
    if (Array.isArray(no)) return no.forEach(visitar);
    if (!no || typeof no !== "object") return;
    for (const [chave, valor] of Object.entries(no)) {
      if (chave === "fee_details" && Array.isArray(valor)) {
        for (const f of valor) {
          const n = Number((f as { amount?: unknown })?.amount);
          if (Number.isFinite(n)) {
            total += n;
            achou = true;
          }
        }
      } else visitar(valor);
    }
  };
  visitar(resposta);
  return achou ? Math.round(total * 100) / 100 : null;
}

async function consultar(accessToken: string, caminho: string): Promise<unknown | null> {
  const r = await fetch(`https://api.mercadopago.com${caminho}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(5000),
  });
  if (!r.ok) return null;
  return r.json().catch(() => null);
}

/** Melhor esforço, NUNCA lança nem atrasa a confirmação do pedido: busca a order no Mercado Pago
 * (e, se ela não trouxer a taxa, o pagamento na API de Payments) e grava em `transacoes.taxa_gateway`.
 * Se não achar, deixa em 0 e guarda a resposta crua em `eventos_saude` pra descobrir o campo certo. */
export async function gravarTaxaMercadoPago(accessToken: string | null, orderId: string, pedidoId: string, lojaId?: string): Promise<void> {
  try {
    if (!accessToken || !orderId) return;
    const order = await consultar(accessToken, `/v1/orders/${encodeURIComponent(orderId)}`);
    let taxa = somarTaxasMercadoPago(order);
    const tentativas: Record<string, unknown> = { order };

    if (taxa === null) {
      // a Orders API pode não trazer a taxa; o pagamento por trás dela (API de Payments) traz
      const pagamentos = (order as { transactions?: { payments?: Array<{ id?: string; reference_id?: string }> } } | null)?.transactions?.payments ?? [];
      for (const pg of pagamentos) {
        for (const id of [pg.reference_id, pg.id]) {
          if (!id || taxa !== null) continue;
          const dados = await consultar(accessToken, `/v1/payments/${encodeURIComponent(id)}`);
          tentativas[`payments/${id}`] = dados;
          taxa = somarTaxasMercadoPago(dados);
        }
      }
    }

    if (taxa === null) {
      // a order de Pix não expõe id numérico de pagamento: procura o pagamento pela referência do pedido
      const busca = await consultar(accessToken, `/v1/payments/search?external_reference=${encodeURIComponent(pedidoId)}`);
      tentativas.busca_external_reference = busca;
      taxa = somarTaxasMercadoPago(busca);
    }

    if (taxa === null) {
      console.warn("taxa mercadopago: sem fee_details", JSON.stringify(tentativas).slice(0, 1500));
      await createServiceRoleClient().from("eventos_saude").insert({
        loja_id: lojaId ?? null,
        tipo: "webhook_pagamento",
        mensagem: "Taxa do Mercado Pago não encontrada na resposta (diagnóstico).",
        detalhe: { pedidoId, tentativas },
      });
      return;
    }
    const { error } = await createServiceRoleClient().from("transacoes").update({ taxa_gateway: taxa }).eq("pedido_id", pedidoId);
    if (error) console.error("taxa mercadopago: não gravou", error.message);
  } catch (e) {
    console.error("taxa mercadopago: falha", e);
  }
}
