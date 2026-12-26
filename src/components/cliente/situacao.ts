import type { EntregaStatus } from "@/lib/entrega/pedido";
import type { StatusPedido } from "@/lib/types";

export type Situacao = "pendente" | "preparo" | "pronto" | "entrega" | "erro" | "concluido";

/** Cor do texto e fundo suave de cada situação (tokens --mv-sit-* em app/tokens.css). */
export const COR_SITUACAO: Record<Situacao, { texto: string; selo: string; cheio: string; borda: string }> = {
  pendente: { texto: "text-sit-pendente", selo: "bg-sit-pendente-suave text-sit-pendente", cheio: "bg-sit-pendente", borda: "border-sit-pendente" },
  preparo: { texto: "text-sit-preparo", selo: "bg-sit-preparo-suave text-sit-preparo", cheio: "bg-sit-preparo", borda: "border-sit-preparo" },
  pronto: { texto: "text-sit-pronto", selo: "bg-sit-pronto-suave text-sit-pronto", cheio: "bg-sit-pronto", borda: "border-sit-pronto" },
  entrega: { texto: "text-sit-entrega", selo: "bg-sit-entrega-suave text-sit-entrega", cheio: "bg-sit-entrega", borda: "border-sit-entrega" },
  erro: { texto: "text-sit-erro", selo: "bg-sit-erro-suave text-sit-erro", cheio: "bg-sit-erro", borda: "border-sit-erro" },
  concluido: { texto: "text-sit-concluido", selo: "bg-sit-concluido-suave text-sit-concluido", cheio: "bg-sit-concluido", borda: "border-sit-concluido" },
};

/** Rótulo e situação do pedido como o cliente vê. O rótulo sempre acompanha a cor. */
export function situacaoDoPedido(p: {
  status: StatusPedido;
  entrega: boolean;
  entregaStatus?: EntregaStatus | null;
  /** pago, mas um item esgotou: a loja decide se atende ou estorna */
  semEstoque?: boolean;
  /** a pagar na entrega, esperando a loja aceitar */
  aguardandoAceite?: boolean;
}): { rotulo: string; situacao: Situacao } {
  if (p.semEstoque) return { rotulo: "Pagamento recebido", situacao: "pendente" };
  if (p.aguardandoAceite) return { rotulo: "Aguardando a loja aceitar", situacao: "pendente" };
  switch (p.status) {
    case "aguardando_pagamento":
      return { rotulo: "Aguardando pagamento", situacao: "pendente" };
    case "recebido":
    case "em_preparo":
      return { rotulo: "Em preparo", situacao: "preparo" };
    case "finalizado":
      if (!p.entrega) return { rotulo: "Pronto para retirada", situacao: "pronto" };
      return p.entregaStatus === "a_caminho"
        ? { rotulo: "Saiu para entrega", situacao: "entrega" }
        : { rotulo: "Pronto, saindo para entrega", situacao: "pronto" };
    case "retirado":
      return { rotulo: p.entrega ? "Entregue" : "Retirado", situacao: "concluido" };
    case "cancelado":
      return { rotulo: "Cancelado", situacao: "erro" };
  }
}
