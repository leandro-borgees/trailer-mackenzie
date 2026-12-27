// Quais pedidos vieram de um anúncio: o link leva ?anuncio=<id>, o aparelho lembra por 7 dias e o checkout grava no pedido.
export const PARAMETRO = "anuncio";
export const chaveAnuncio = (lojaId: string) => `anuncio:${lojaId}`;
const PRAZO = 7 * 86_400_000;

export const anuncioValido = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);

export const guardarAnuncio = (id: string, agora = Date.now()) => JSON.stringify({ id, em: agora });

export function lerAnuncio(guardado: string | null, agora = Date.now()): string | null {
  try {
    const v = JSON.parse(guardado ?? "null");
    return v && anuncioValido(v.id) && agora - v.em <= PRAZO ? v.id : null;
  } catch {
    return null;
  }
}

/** O que vai junto no checkout. Navegador que bloqueia armazenamento só não atribui. */
export function anuncioDoAparelho(lojaId: string, ler = (chave: string) => localStorage.getItem(chave)): string | undefined {
  try {
    return lerAnuncio(ler(chaveAnuncio(lojaId))) ?? undefined;
  } catch {
    return undefined;
  }
}

export function resumoPedidos(pedidos: { status: string; valor_total: number | string; recebimento_pendente?: boolean }[]) {
  const pagos = pedidos.filter((p) => p.status !== "aguardando_pagamento" && p.status !== "cancelado" && !p.recebimento_pendente);
  return { pedidos: pagos.length, vendas: pagos.reduce((s, p) => s + Math.round(Number(p.valor_total) * 100), 0) / 100 };
}
