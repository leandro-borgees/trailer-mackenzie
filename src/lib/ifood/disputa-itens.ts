// Troca o id bruto do iFood (item/opção dentro do PEDIDO) pelo nome que o cliente reconhece,
// usando o que já está gravado em pedido_itens. Puro: não fala com o banco.

export interface ItemDisputaBruto {
  id: string | null;
  quantidade: number;
  motivo: string | null;
  nivel: "item" | "complemento";
}

export interface PedidoItemParaResolucao {
  nome_produto_no_momento: string;
  origem_item_id: string | null;
  opcoes: { id_externo?: string; nome: string }[] | null;
}

export interface ItemDisputaResolvido {
  nome: string;
  quantidade: number;
  motivo: string | null;
}

export function resolverItensDisputa(brutos: ItemDisputaBruto[], itensDoPedido: PedidoItemParaResolucao[]): ItemDisputaResolvido[] {
  return brutos.map((bruto) => {
    if (bruto.nivel === "item") {
      const item = itensDoPedido.find((i) => i.origem_item_id === bruto.id);
      return { nome: item?.nome_produto_no_momento ?? "Item do pedido", quantidade: bruto.quantidade, motivo: bruto.motivo };
    }
    for (const item of itensDoPedido) {
      const opcao = item.opcoes?.find((o) => o.id_externo === bruto.id);
      if (opcao) return { nome: opcao.nome, quantidade: bruto.quantidade, motivo: bruto.motivo };
    }
    return { nome: "Complemento do pedido", quantidade: bruto.quantidade, motivo: bruto.motivo };
  });
}
