import type { Produto } from "@/lib/types";
import { precoComDesconto } from "./preco";

export interface PromocaoVigente {
  percentual: number;
  escopo: "produto" | "categoria";
  produto_id: string | null;
  categoria: string | null;
  /** true: pedido com este item sai sem taxa de entrega (vale igual no banco, ao criar o pedido) */
  frete_gratis: boolean;
}

// Mesmo cálculo da função percentual_promocao / criar_pedido no banco (maior
// percentual vigente, sem acumular). O servidor é quem cobra; aqui é só a
// exibição do preço promocional no cardápio.
function melhorPromocaoDe(p: Produto, promocoes: PromocaoVigente[]): PromocaoVigente | null {
  return promocoes.reduce<PromocaoVigente | null>((melhor, promo) => {
    const vale =
      (promo.escopo === "produto" && promo.produto_id === p.id) ||
      (promo.escopo === "categoria" && promo.categoria !== null && promo.categoria === p.categoria);
    if (!vale) return melhor;
    return !melhor || promo.percentual > melhor.percentual ? promo : melhor;
  }, null);
}

export function aplicarPromocoes(produtos: Produto[], promocoes: PromocaoVigente[]): Produto[] {
  if (promocoes.length === 0) return produtos;
  return produtos.map((p) => {
    const promo = melhorPromocaoDe(p, promocoes);
    if (!promo || promo.percentual <= 0) return p;
    return {
      ...p,
      preco_original: p.preco,
      preco: precoComDesconto(p.preco, promo.percentual),
      desconto_percentual: promo.percentual,
      frete_gratis_promocao: promo.frete_gratis,
      tamanhos: p.tamanhos.map((t) => ({ ...t, preco_original: t.preco, preco: precoComDesconto(t.preco, promo.percentual) })),
    };
  });
}
