import type { Produto } from "@/lib/types";

// sobremesa vem antes de bebida
const COMPLEMENTOS = [/sobremesa|doce/i, /bebida|suco|refri/i];

/** O que oferecer no carrinho: itens de categorias que ainda não estão nele e que entram com um toque. */
export function sugerir(produtos: Produto[], noCarrinho: Produto[], max = 3): Produto[] {
  if (noCarrinho.length === 0) return [];
  const grupo = (p: Produto) => COMPLEMENTOS.findIndex((re) => re.test(p.categoria ?? ""));
  const jaTem = new Set(noCarrinho.map(grupo));
  const ids = new Set(noCarrinho.map((p) => p.id));
  return produtos
    .filter((p) => {
      const g = grupo(p);
      return (
        g >= 0 && !jaTem.has(g) && !ids.has(p.id) && p.ativo && !p.rascunho && p.disponivel_hoje && p.preco > 0 &&
        p.tamanhos.length === 0 && !(p.grupos ?? []).some((x) => x.minimo > 0) && !(p.gerenciar_estoque && !(Number(p.estoque_quantidade) > 0))
      );
    })
    .sort((a, b) => grupo(a) - grupo(b))
    .slice(0, max);
}
