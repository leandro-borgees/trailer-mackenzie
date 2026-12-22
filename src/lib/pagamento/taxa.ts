import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { ehReferenciaDePagamento, separarTaxas } from "./mercadopago-payments";

// pagamento nesses estados vem com líquido 0: contar geraria uma "taxa" igual ao valor da venda
const NAO_APROVADOS = new Set(["pending", "in_process", "in_mediation", "rejected", "cancelled", "canceled", "authorized", "action_required", "created", "processing", "failed", "refunded", "charged_back"]);

/** Taxa do Mercado Pago a partir de uma resposta de pagamento, procurando em qualquer nível:
 * 1) soma de `fee_details[].amount`; 2) senão, `transaction_amount - transaction_details.net_received_amount`
 * (o líquido que a API de Payments devolve). Retorna null se não achar — nunca chuta um valor. */
export function somarTaxasMercadoPago(resposta: unknown): number | null {
  let porFee = 0;
  let achouFee = false;
  let porLiquido = 0;
  let achouLiquido = false;
  const visitar = (no: unknown) => {
    if (Array.isArray(no)) return no.forEach(visitar);
    if (!no || typeof no !== "object") return;
    const obj = no as Record<string, unknown>;
    if (typeof obj.status === "string" && NAO_APROVADOS.has(obj.status)) return;
    const liquido = Number((obj.transaction_details as { net_received_amount?: unknown } | undefined)?.net_received_amount);
    const bruto = Number(obj.transaction_amount);
    if (Number.isFinite(liquido) && liquido > 0 && Number.isFinite(bruto) && obj.transaction_details) {
      porLiquido += bruto - liquido;
      achouLiquido = true;
    }
    for (const [chave, valor] of Object.entries(obj)) {
      if (chave === "fee_details" && Array.isArray(valor)) {
        for (const f of valor) {
          const n = Number((f as { amount?: unknown })?.amount);
          if (Number.isFinite(n)) {
            porFee += n;
            achouFee = true;
          }
        }
      } else visitar(valor);
    }
  };
  visitar(resposta);
  const total = achouFee ? porFee : achouLiquido ? porLiquido : null;
  return total === null ? null : Math.max(0, Math.round(total * 100) / 100);
}

async function consultar(accessToken: string, caminho: string): Promise<unknown | null> {
  const r = await fetch(`https://api.mercadopago.com${caminho}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(5000),
  });
  if (!r.ok) return null;
  return r.json().catch(() => null);
}

export type ResultadoTaxa = "gravada" | "indisponivel";

/** Melhor esforço, NUNCA lança: busca a order no Mercado Pago (e, se ela não trouxer a taxa, o pagamento na API
 * de Payments) e registra por `registrar_taxa_gateway`, que vale uma vez por pedido e funciona mesmo antes de a
 * transação existir. Se não achar, o líquido fica "pendente de conciliação" e dá pra chamar de novo depois. */
export async function gravarTaxaMercadoPago(accessToken: string | null, orderId: string, pedidoId: string, lojaId?: string): Promise<ResultadoTaxa> {
  try {
    if (!accessToken || !orderId) return "indisponivel";
    if (ehReferenciaDePagamento(orderId)) {
      // venda com comissão: taxa do MP e comissão vão separadas, e juntas numa gravação só
      const valores = separarTaxas(await consultar(accessToken, `/v1/payments/${orderId}`));
      if (!valores) return "indisponivel";
      const { error } = await createServiceRoleClient().rpc("registrar_taxa_e_comissao", { p_pedido_id: pedidoId, p_taxa: valores.taxa, p_comissao: valores.comissao });
      if (error) {
        console.error("taxa mercadopago: não gravou", error.message);
        return "indisponivel";
      }
      return "gravada";
    }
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
      return "indisponivel";
    }
    const { error } = await createServiceRoleClient().rpc("registrar_taxa_gateway", { p_pedido_id: pedidoId, p_taxa: taxa });
    if (error) {
      console.error("taxa mercadopago: não gravou", error.message);
      return "indisponivel";
    }
    return "gravada";
  } catch (e) {
    console.error("taxa mercadopago: falha", e);
    return "indisponivel";
  }
}
