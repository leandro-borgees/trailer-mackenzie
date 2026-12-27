export type Cena = "espera" | "cozinha" | "pronto" | "rua" | "fim";

export function cenaDoPedido({ status, entrega, entregaStatus }: { status: string; entrega: boolean; entregaStatus?: string | null }): Cena | null {
  if (status === "cancelado") return null;
  if (status === "aguardando_pagamento") return "espera";
  if (status === "retirado") return "fim";
  if (status === "finalizado") return entrega && entregaStatus === "a_caminho" ? "rua" : "pronto";
  return "cozinha";
}
