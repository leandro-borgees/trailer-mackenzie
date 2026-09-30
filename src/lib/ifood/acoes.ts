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
