// Remonta o carrinho a partir de um pedido antigo, com preço e disponibilidade de agora.
import { precoUnitarioItem, type ItemCarrinho } from "./cart-context";
import { reconciliarCarrinho } from "./reconciliar";
import { formatMoney, formatNomeItemPedido } from "@/lib/format";
import type { PedidoItem, Produto } from "@/lib/types";

/** O pedido guarda tamanho e complementos só pelo nome: o que não der para casar com certeza fica de fora. */
function montar(item: PedidoItem, produto: Produto): ItemCarrinho | null {
  const tamanho = item.tamanho_nome ? produto.tamanhos.find((t) => t.nome === item.tamanho_nome) : null;
  if (tamanho === undefined) return null;
  const todas = (produto.grupos ?? []).flatMap((g) => g.opcoes);
  const opcoes: ItemCarrinho["opcoes"] = [];
  for (const o of item.opcoes ?? []) {
    const iguais = todas.filter((x) => x.nome === o.nome);
    if (iguais.length !== 1) return null;
    opcoes.push({ id: iguais[0].id, nome: o.nome, preco: iguais[0].preco, quantidade: o.quantidade });
  }
  return {
    produto,
    tamanho: tamanho ? { id: tamanho.id, nome: tamanho.nome, preco: tamanho.preco } : null,
    quantidade: item.quantidade,
    observacoes: item.observacoes ?? "",
    opcoes,
  };
}

export function pedirDeNovo(antigos: PedidoItem[], produtos: Produto[]): { itens: ItemCarrinho[]; avisos: string[] } {
  const itens: ItemCarrinho[] = [];
  const avisos: string[] = [];
  for (const a of antigos) {
    const nome = formatNomeItemPedido(a.nome_produto_no_momento, a.tamanho_nome);
    const produto = produtos.find((p) => p.id === a.produto_id);
    if (!produto) {
      avisos.push(`${nome} saiu do cardápio.`);
      continue;
    }
    if (!produto.disponivel_hoje) {
      avisos.push(`${nome} está esgotado hoje.`);
      continue;
    }
    const montado = montar(a, produto);
    // confere disponibilidade dos complementos e o mínimo e máximo de cada grupo
    const atual = montado && reconciliarCarrinho([montado], produtos).itens[0];
    if (!atual) {
      avisos.push(`As opções de ${nome} mudaram: escolha de novo no cardápio.`);
      continue;
    }
    const antes = Number(a.preco_no_momento);
    const depois = precoUnitarioItem(atual);
    if (Math.round(antes * 100) !== Math.round(depois * 100)) avisos.push(`${nome} agora custa ${formatMoney(depois)} (era ${formatMoney(antes)}).`);
    itens.push(atual);
  }
  return { itens, avisos };
}
