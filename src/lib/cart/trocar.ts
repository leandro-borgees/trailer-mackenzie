import { chaveDoItem, type ItemCarrinho } from "./cart-context";

/** Troca a linha editada no mesmo lugar; se ficar igual a outra linha, as quantidades se juntam. */
export function trocarLinha(itens: ItemCarrinho[], chaveAntiga: string, novo: ItemCarrinho): ItemCarrinho[] {
  const chaveNova = chaveDoItem(novo);
  const posicao = itens.findIndex((i) => chaveDoItem(i) === chaveAntiga);
  if (posicao < 0) return [...itens, novo];
  const gemea = chaveNova !== chaveAntiga ? itens.find((i) => chaveDoItem(i) === chaveNova) : undefined;
  return itens
    .map((i, n) => (n === posicao ? { ...novo, quantidade: novo.quantidade + (gemea?.quantidade ?? 0) } : i))
    .filter((i) => i !== gemea);
}
