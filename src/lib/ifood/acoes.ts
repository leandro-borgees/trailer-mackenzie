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

/** Etapa "saiu pra entrega" do painel: só vale pra entrega feita pela própria loja
 * (DELIVERY + deliveredBy MERCHANT). Critério de homologação do iFood: o `readyToPickup`
 * ("Pronto") vem ANTES; depois o `dispatch` (evento DSP). Retirada e entrega do iFood não
 * têm essa chamada. ⚠️ Regra conforme a documentação, ainda não validada contra o iFood;
 * se não der pra ler o pedido, não despacha. */
export async function despacharSeEntregaPropria(lojaId: string, orderId: string) {
  const pedido = await ifoodFetch<{ orderType?: string; delivery?: { deliveredBy?: string } }>(lojaId, `/order/v1.0/orders/${orderId}`).catch(
    () => null,
  );
  if (pedido?.orderType === "DELIVERY" && pedido.delivery?.deliveredBy === "MERCHANT") await despacharPedido(lojaId, orderId);
}

interface MotivoCancelamento {
  cancelCodeId?: string;
  cancellationCode?: string;
  description?: string;
}

export interface MotivoCancelamentoPedido {
  codigo: string;
  descricao: string;
}

/** Motivos de cancelamento que o iFood aceita pra ESTE pedido (o lojista escolhe um na tela). */
export async function motivosDeCancelamento(lojaId: string, orderId: string): Promise<MotivoCancelamentoPedido[]> {
  const motivos = await ifoodFetch<MotivoCancelamento[]>(lojaId, `/order/v1.0/orders/${orderId}/cancellationReasons`);
  return (motivos ?? [])
    .map((m) => ({ codigo: String(m.cancelCodeId ?? m.cancellationCode ?? ""), descricao: m.description ?? "" }))
    .filter((m) => m.codigo);
}

/** Pede o cancelamento com o motivo escolhido pelo lojista. O código é conferido de novo contra a
 * lista do iFood (nunca confia no que veio do navegador); sem escolha, usa o primeiro motivo. */
export async function cancelarPedido(lojaId: string, orderId: string, codigoEscolhido?: string) {
  const motivos = await motivosDeCancelamento(lojaId, orderId);
  const motivo = codigoEscolhido ? motivos.find((m) => m.codigo === codigoEscolhido) : motivos[0];
  if (!motivo) {
    throw new Error(
      codigoEscolhido ? "Motivo de cancelamento inválido para este pedido." : "O iFood não liberou nenhum motivo de cancelamento para este pedido.",
    );
  }
  return ifoodPost(lojaId, `/order/v1.0/orders/${orderId}/requestCancellation`, {
    reason: motivo.descricao || "Cancelado pela loja",
    cancellationCode: motivo.codigo,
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
