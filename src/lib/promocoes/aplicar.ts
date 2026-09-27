import type { Produto } from "@/lib/types";

export interface PromocaoVigente {
  percentual: number;
  escopo: "produto" | "categoria";
  produto_id: string | null;
  categoria: string | null;
}

// Mesmo cálculo da função percentual_promocao / criar_pedido no banco (maior
// percentual vigente, sem acumular). O servidor é quem cobra; aqui é só a
// exibição do preço promocional no cardápio.
function percentualDe(p: Produto, promocoes: PromocaoVigente[]): number {
  return promocoes.reduce((maior, promo) => {
    const vale =
      (promo.escopo === "produto" && promo.produto_id === p.id) ||
      (promo.escopo === "categoria" && promo.categoria !== null && promo.categoria === p.categoria);
    return vale ? Math.max(maior, promo.percentual) : maior;
  }, 0);
}

const comDesconto = (preco: number, percentual: number) => Math.round(preco * (1 - percentual / 100) * 100) / 100;

export function aplicarPromocoes(produtos: Produto[], promocoes: PromocaoVigente[]): Produto[] {
  if (promocoes.length === 0) return produtos;
  return produtos.map((p) => {
    const percentual = percentualDe(p, promocoes);
    if (percentual <= 0) return p;
    return {
      ...p,
      preco_original: p.preco,
      preco: comDesconto(p.preco, percentual),
      desconto_percentual: percentual,
      tamanhos: p.tamanhos.map((t) => ({ ...t, preco_original: t.preco, preco: comDesconto(t.preco, percentual) })),
    };
  });
}
