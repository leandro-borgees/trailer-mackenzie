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

/** Melhor esforço, NUNCA lança nem atrasa a confirmação do pedido: busca a order no Mercado Pago
 * e grava a taxa em `transacoes.taxa_gateway`. Se a resposta não trouxer a taxa, deixa em 0 e registra no log. */
export async function gravarTaxaMercadoPago(accessToken: string | null, orderId: string, pedidoId: string): Promise<void> {
  try {
    if (!accessToken || !orderId) return;
    const resposta = await fetch(`https://api.mercadopago.com/v1/orders/${encodeURIComponent(orderId)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(5000),
    });
    const dados = await resposta.json().catch(() => null);
    if (!resposta.ok) {
      console.error("taxa mercadopago: consulta falhou", resposta.status);
      return;
    }
    const taxa = somarTaxasMercadoPago(dados);
    if (taxa === null) {
      // ajuda a descobrir o campo certo no 1º pedido real
      console.warn("taxa mercadopago: order sem fee_details", JSON.stringify(dados).slice(0, 1500));
      return;
    }
    const { error } = await createServiceRoleClient().from("transacoes").update({ taxa_gateway: taxa }).eq("pedido_id", pedidoId);
    if (error) console.error("taxa mercadopago: não gravou", error.message);
  } catch (e) {
    console.error("taxa mercadopago: falha", e);
  }
}
