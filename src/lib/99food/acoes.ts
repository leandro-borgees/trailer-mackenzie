import { acaoNoPedido } from "./client";

export const confirmarPedido99 = (lojaId: string, orderId: string) => acaoNoPedido(lojaId, "/v1/order/order/confirm", orderId);
export const pedidoPronto99 = (lojaId: string, orderId: string) => acaoNoPedido(lojaId, "/v1/order/order/ready", orderId);
/** Só pra entrega feita pela própria loja. */
export const pedidoEntregue99 = (lojaId: string, orderId: string) => acaoNoPedido(lojaId, "/v1/order/order/delivered", orderId);
/** Só pra pedido de retirada: o cliente veio buscar. */
export const pedidoRetirado99 = (lojaId: string, orderId: string) => acaoNoPedido(lojaId, "/v1/order/order/finish", orderId);
export const cancelarPedido99 = (lojaId: string, orderId: string, codigo: string, motivo: string) =>
  acaoNoPedido(lojaId, "/v1/order/order/cancel", orderId, { reason_id: Number(codigo), reason: motivo });
