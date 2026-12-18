import type { ConexaoId } from "@/lib/integracoes/conexoes";
import { acaoNoPedido } from "./client";

export const confirmarPedido99 = (conexao: ConexaoId, orderId: string) => acaoNoPedido(conexao, "/v1/order/order/confirm", orderId);
export const pedidoPronto99 = (conexao: ConexaoId, orderId: string) => acaoNoPedido(conexao, "/v1/order/order/ready", orderId);
/** Só pra entrega feita pela própria loja. */
export const pedidoEntregue99 = (conexao: ConexaoId, orderId: string) => acaoNoPedido(conexao, "/v1/order/order/delivered", orderId);
/** Só pra pedido de retirada: o cliente veio buscar. */
export const pedidoRetirado99 = (conexao: ConexaoId, orderId: string) => acaoNoPedido(conexao, "/v1/order/order/finish", orderId);
export const cancelarPedido99 = (conexao: ConexaoId, orderId: string, codigo: string, motivo: string) =>
  acaoNoPedido(conexao, "/v1/order/order/cancel", orderId, { reason_id: Number(codigo), reason: motivo });
