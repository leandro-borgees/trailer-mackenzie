// Pix gerado e ainda não confirmado: o carrinho só é limpo quando o pedido é pago,
// mesmo que o cliente saia da tela do QR code. Guardado por loja, no aparelho.

const chave = (lojaId: string) => `trailler:pix-pendente:${lojaId}`;

export function guardarPixPendente(lojaId: string, pedidoId: string) {
  try {
    window.localStorage.setItem(chave(lojaId), pedidoId);
  } catch {
    // sem localStorage o carrinho também não persiste
  }
}

export function lerPixPendente(lojaId: string): string | null {
  try {
    return window.localStorage.getItem(chave(lojaId));
  } catch {
    return null;
  }
}

export function esquecerPixPendente(lojaId: string) {
  try {
    window.localStorage.removeItem(chave(lojaId));
  } catch {
    // idem
  }
}

/** O que fazer com o carrinho ao ver a situação de um pedido. */
export function acaoDoPixPendente(
  pendenteId: string | null,
  pedido: { id: string; status: string; estoque_pendente_em?: string | null },
): "manter" | "limpar" | "esquecer" {
  if (!pendenteId || pedido.id !== pendenteId) return "manter";
  // pago com item esgotado fica "aguardando_pagamento" com esta data
  if (pedido.estoque_pendente_em) return "limpar";
  if (pedido.status === "aguardando_pagamento") return "manter";
  // cancelado sem pagar: o carrinho continua sendo do cliente
  if (pedido.status === "cancelado") return "esquecer";
  return "limpar";
}
