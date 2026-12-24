// Pix gerado e ainda não confirmado: o carrinho só é limpo quando o pedido é pago,
// mesmo que o cliente saia da tela do QR code. Guardado por loja, no aparelho.

const chave = (lojaId: string) => `trailler:pix-pendente:${lojaId}`;

/** Um Pix gerado e as quantidades do carrinho que ele cobra (chave da linha -> quantidade). */
export interface PixPendente {
  id: string;
  itens: Record<string, number>;
  /** o que foi pedido ao servidor: o mesmo carrinho reaproveita o mesmo Pix */
  assinatura?: string;
}

export function lerPixPendentes(lojaId: string): PixPendente[] {
  try {
    const salvo: unknown = JSON.parse(window.localStorage.getItem(chave(lojaId)) ?? "[]");
    return Array.isArray(salvo) ? (salvo as PixPendente[]) : [];
  } catch {
    return [];
  }
}

function gravar(lojaId: string, lista: PixPendente[]) {
  try {
    if (lista.length) window.localStorage.setItem(chave(lojaId), JSON.stringify(lista));
    else window.localStorage.removeItem(chave(lojaId));
  } catch {
    // sem localStorage o carrinho também não persiste
  }
}

/** Gerar outro Pix não esquece o anterior: qualquer um deles ainda pode ser pago. */
export function guardarPixPendente(lojaId: string, pendente: PixPendente) {
  gravar(lojaId, [...lerPixPendentes(lojaId).filter((p) => p.id !== pendente.id), pendente].slice(-10));
}

export function esquecerPixPendente(lojaId: string, pedidoId: string) {
  gravar(lojaId, lerPixPendentes(lojaId).filter((p) => p.id !== pedidoId));
}

/** Carrinho esvaziado: não sobra nada que um Pix antigo possa descontar. */
export function esquecerTodosPixPendentes(lojaId: string) {
  gravar(lojaId, []);
}

/** Tira do carrinho só o que foi pago; o que o cliente acrescentou depois fica. */
export function descontarPagos<T extends { quantidade: number }>(itens: T[], pagos: Record<string, number>, chaveDe: (item: T) => string): T[] {
  return itens.flatMap((item) => {
    const resta = item.quantidade - (pagos[chaveDe(item)] ?? 0);
    return resta === item.quantidade ? [item] : resta > 0 ? [{ ...item, quantidade: resta }] : [];
  });
}

/** O que fazer com o carrinho ao ver a situação de um pedido. */
export function acaoDoPixPendente(
  pendentes: PixPendente[],
  pedido: { id: string; status: string; estoque_pendente_em?: string | null },
): "manter" | "descontar" | "esquecer" {
  if (!pendentes.some((p) => p.id === pedido.id)) return "manter";
  // pago com item esgotado fica "aguardando_pagamento" com esta data
  if (pedido.estoque_pendente_em) return "descontar";
  if (pedido.status === "aguardando_pagamento") return "manter";
  // cancelado sem pagar: o carrinho continua sendo do cliente
  if (pedido.status === "cancelado") return "esquecer";
  return "descontar";
}
