// Carrinho salvo no aparelho x cardápio de agora: preço, tamanho, complemento e disponibilidade.
import { precoUnitarioItem, type ItemCarrinho } from "./cart-context";
import { formatMoney } from "@/lib/format";
import type { Produto } from "@/lib/types";

function atualizarItem(item: ItemCarrinho, produto: Produto): ItemCarrinho | null {
  const tamanho = item.tamanho ? produto.tamanhos.find((t) => t.id === item.tamanho!.id) : null;
  if (tamanho === undefined || (!item.tamanho && produto.tamanhos.length > 0)) return null;

  const grupos = produto.grupos ?? [];
  const todas = grupos.flatMap((g) => g.opcoes);
  const opcoes: ItemCarrinho["opcoes"] = [];
  for (const o of item.opcoes ?? []) {
    const atual = todas.find((x) => x.id === o.id);
    if (!atual || !atual.disponivel) return null;
    opcoes.push({ id: atual.id, nome: atual.nome, preco: atual.preco, quantidade: o.quantidade });
  }
  // a loja pode ter mudado o mínimo ou o máximo de um grupo
  for (const g of grupos) {
    if (g.opcoes.length === 0) continue;
    const total = g.opcoes.reduce((s, x) => s + (opcoes.find((o) => o.id === x.id)?.quantidade ?? 0), 0);
    if (total < g.minimo || total > g.maximo) return null;
  }
  return { ...item, produto, tamanho: tamanho ? { id: tamanho.id, nome: tamanho.nome, preco: tamanho.preco } : null, opcoes };
}

/** Devolve o carrinho com os dados atuais e o que o cliente precisa saber do que mudou. */
export function reconciliarCarrinho(itens: ItemCarrinho[], produtos: Produto[]): { itens: ItemCarrinho[]; avisos: string[] } {
  const avisos: string[] = [];
  const novos = itens.flatMap((item) => {
    const nome = item.produto.nome;
    const produto = produtos.find((p) => p.id === item.produto.id);
    if (!produto) {
      avisos.push(`${nome} saiu do cardápio e foi tirado do carrinho.`);
      return [];
    }
    if (!produto.disponivel_hoje) {
      avisos.push(`${nome} esgotou e foi tirado do carrinho.`);
      return [];
    }
    const atual = atualizarItem(item, produto);
    if (!atual) {
      avisos.push(`As opções de ${nome} mudaram. Ele foi tirado do carrinho: escolha de novo no cardápio.`);
      return [];
    }
    const antes = precoUnitarioItem(item);
    const depois = precoUnitarioItem(atual);
    if (Math.round(antes * 100) !== Math.round(depois * 100)) avisos.push(`O preço de ${nome} mudou de ${formatMoney(antes)} para ${formatMoney(depois)}.`);
    return [atual];
  });
  return { itens: novos, avisos };
}
