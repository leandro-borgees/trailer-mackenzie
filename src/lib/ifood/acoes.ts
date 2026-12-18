import type { ConexaoId } from "@/lib/integracoes/conexoes";
import { ifoodFetch, ifoodPost } from "./client";

// Ações da loja sobre um pedido do iFood. ⚠️ Caminhos conforme a API de
// pedidos (v1.0); confirmar no portal.

export function confirmarPedido(conexao: ConexaoId, orderId: string) {
  return ifoodPost(conexao, `/order/v1.0/orders/${orderId}/confirm`);
}

export function iniciarPreparo(conexao: ConexaoId, orderId: string) {
  return ifoodPost(conexao, `/order/v1.0/orders/${orderId}/startPreparation`);
}

export function pedidoPronto(conexao: ConexaoId, orderId: string) {
  return ifoodPost(conexao, `/order/v1.0/orders/${orderId}/readyToPickup`);
}

export function despacharPedido(conexao: ConexaoId, orderId: string) {
  return ifoodPost(conexao, `/order/v1.0/orders/${orderId}/dispatch`);
}

/** Etapa "saiu pra entrega" do painel: só vale pra entrega feita pela própria loja
 * (DELIVERY + deliveredBy MERCHANT). Critério de homologação do iFood: o `readyToPickup`
 * ("Pronto") vem ANTES; depois o `dispatch` (evento DSP). Retirada e entrega do iFood não
 * têm essa chamada. ⚠️ Regra conforme a documentação, ainda não validada contra o iFood;
 * se não der pra ler o pedido, não despacha. */
export async function despacharSeEntregaPropria(conexao: ConexaoId, orderId: string): Promise<boolean> {
  const pedido = await ifoodFetch<{
    orderType?: string;
    orderTiming?: string;
    schedule?: { deliveryDateTimeStart?: string };
    delivery?: { deliveredBy?: string; deliveryDateTime?: string };
  }>(conexao, `/order/v1.0/orders/${orderId}`).catch(() => null);
  if (pedido?.orderType === "DELIVERY" && pedido.delivery?.deliveredBy === "MERCHANT") {
    // Pedido AGENDADO: o dispatch só vale a partir do início da janela de entrega (o assistente de homologação
    // reprovou o cenário "Despachado Agendado" porque despachamos antes dela).
    if (pedido.orderTiming === "SCHEDULED") {
      const inicio = pedido.schedule?.deliveryDateTimeStart ?? pedido.delivery?.deliveryDateTime;
      const quando = inicio ? new Date(inicio) : null;
      if (quando && !Number.isNaN(quando.getTime()) && quando.getTime() > Date.now()) {
        throw new PedidoAgendadoAindaNaoLiberado(quando);
      }
    }
    await despacharPedido(conexao, orderId);
    return true;
  }
  return false;
}

/** Pedido agendado cuja janela de entrega ainda não começou. A mensagem é mostrada ao lojista. */
export class PedidoAgendadoAindaNaoLiberado extends Error {
  constructor(public readonly inicio: Date) {
    super(
      `Pedido agendado: só pode sair para entrega a partir de ${inicio.toLocaleString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })} (horário de Brasília).`,
    );
  }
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
export async function motivosDeCancelamento(conexao: ConexaoId, orderId: string): Promise<MotivoCancelamentoPedido[]> {
  const motivos = await ifoodFetch<MotivoCancelamento[]>(conexao, `/order/v1.0/orders/${orderId}/cancellationReasons`);
  return (motivos ?? [])
    .map((m) => ({ codigo: String(m.cancelCodeId ?? m.cancellationCode ?? ""), descricao: m.description ?? "" }))
    .filter((m) => m.codigo);
}

/** Pede o cancelamento com o motivo escolhido pelo lojista. O código é conferido de novo contra a
 * lista do iFood (nunca confia no que veio do navegador); sem escolha, usa o primeiro motivo. */
export async function cancelarPedido(conexao: ConexaoId, orderId: string, codigoEscolhido?: string) {
  const motivos = await motivosDeCancelamento(conexao, orderId);
  const motivo = codigoEscolhido ? motivos.find((m) => m.codigo === codigoEscolhido) : motivos[0];
  if (!motivo) {
    throw new Error(
      codigoEscolhido ? "Motivo de cancelamento inválido para este pedido." : "O iFood não liberou nenhum motivo de cancelamento para este pedido.",
    );
  }
  return ifoodPost(conexao, `/order/v1.0/orders/${orderId}/requestCancellation`, {
    reason: motivo.descricao || "Cancelado pela loja",
    cancellationCode: motivo.codigo,
  });
}

// Negociação de cancelamento (handshake). ⚠️ Caminhos conforme a documentação do
// módulo de pedidos; confirmar com um caso real.
export function aceitarDisputa(conexao: ConexaoId, disputaId: string) {
  return ifoodPost(conexao, `/order/v1.0/disputes/${disputaId}/accept`);
}

export function recusarDisputa(conexao: ConexaoId, disputaId: string, motivo: string) {
  return ifoodPost(conexao, `/order/v1.0/disputes/${disputaId}/reject`, { reason: motivo });
}
