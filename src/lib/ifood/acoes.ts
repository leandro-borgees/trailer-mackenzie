import { ifoodFetch, ifoodPost } from "./client";

// Ações da loja sobre um pedido do iFood. ⚠️ Caminhos conforme a API de
// pedidos (v1.0); confirmar no portal.

export function confirmarPedido(lojaId: string, orderId: string) {
  return ifoodPost(lojaId, `/order/v1.0/orders/${orderId}/confirm`);
}

export function iniciarPreparo(lojaId: string, orderId: string) {
  return ifoodPost(lojaId, `/order/v1.0/orders/${orderId}/startPreparation`);
}

export function pedidoPronto(lojaId: string, orderId: string) {
  return ifoodPost(lojaId, `/order/v1.0/orders/${orderId}/readyToPickup`);
}

export function despacharPedido(lojaId: string, orderId: string) {
  return ifoodPost(lojaId, `/order/v1.0/orders/${orderId}/dispatch`);
}

/** "Pronto" do painel. Entrega feita pela própria loja (DELIVERY + deliveredBy MERCHANT) é
 * despachada (`dispatch`, evento DSP); retirada e entrega do iFood avisam que está pronto
 * (`readyToPickup`, evento RTP). ⚠️ Regra conforme a documentação do módulo Order, ainda não
 * validada contra o iFood: se não der pra ler o pedido, cai no `readyToPickup` de sempre. */
export async function pedidoProntoOuDespachado(lojaId: string, orderId: string) {
  const pedido = await ifoodFetch<{ orderType?: string; delivery?: { deliveredBy?: string } }>(lojaId, `/order/v1.0/orders/${orderId}`).catch(
    () => null,
  );
  if (pedido?.orderType === "DELIVERY" && pedido.delivery?.deliveredBy === "MERCHANT") return despacharPedido(lojaId, orderId);
  return pedidoPronto(lojaId, orderId);
}

interface MotivoCancelamento {
  cancelCodeId?: string;
  cancellationCode?: string;
  description?: string;
}

/** Pede o cancelamento usando o primeiro motivo que o iFood aceita pra esse pedido. */
export async function cancelarPedido(lojaId: string, orderId: string) {
  const motivos = await ifoodFetch<MotivoCancelamento[]>(lojaId, `/order/v1.0/orders/${orderId}/cancellationReasons`);
  const motivo = motivos?.[0];
  const codigo = motivo?.cancelCodeId ?? motivo?.cancellationCode;
  if (!codigo) throw new Error("O iFood não liberou nenhum motivo de cancelamento para este pedido.");
  return ifoodPost(lojaId, `/order/v1.0/orders/${orderId}/requestCancellation`, {
    reason: motivo?.description ?? "Cancelado pela loja",
    cancellationCode: codigo,
  });
}

// Negociação de cancelamento (handshake). ⚠️ Caminhos conforme a documentação do
// módulo de pedidos; confirmar com um caso real.
export function aceitarDisputa(lojaId: string, disputaId: string) {
  return ifoodPost(lojaId, `/order/v1.0/disputes/${disputaId}/accept`);
}

export function recusarDisputa(lojaId: string, disputaId: string, motivo: string) {
  return ifoodPost(lojaId, `/order/v1.0/disputes/${disputaId}/reject`, { reason: motivo });
}
