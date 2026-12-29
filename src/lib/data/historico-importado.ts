import { modoDemo, vazia } from "@/lib/mock/demo/modo";

export interface PedidoImportado {
  id: string;
  cliente_manual_id: string | null;
  cliente_nome: string;
  numero_externo: string | null;
  feito_em: string;
  valor_total: number;
  forma_pagamento: string | null;
  canal: string | null;
  observacoes: string | null;
  cancelado: boolean;
  endereco_entrega: string | null;
  frete: number;
  desconto: number;
  lote_importacao: string;
  importado_em: string;
  itens: { produto_nome: string; quantidade: number; preco_unitario: number }[];
}

// Leitura server-side do histórico importado (nunca é `pedidos`: ver migration
// 2027-01-30_importacao_historico_pedidos). Se a migration ainda não foi aplicada no banco,
// devolve lista vazia em vez de derrubar a tela.
export async function getHistoricoImportado(lojaId: string): Promise<PedidoImportado[]> {
  if (modoDemo) return vazia(lojaId) ? [] : [];
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("pedidos_importados")
    .select(
      "id, cliente_manual_id, cliente_nome, numero_externo, feito_em, valor_total, forma_pagamento, canal, observacoes, cancelado, endereco_entrega, frete, desconto, lote_importacao, importado_em, pedido_itens_importados(produto_nome, quantidade, preco_unitario)",
    )
    .eq("loja_id", lojaId)
    .order("feito_em", { ascending: false });
  if (error) {
    console.error("pedidos_importados:", error.message);
    return [];
  }
  return (data ?? []).map((p) => ({
    id: p.id,
    cliente_manual_id: p.cliente_manual_id,
    cliente_nome: p.cliente_nome,
    numero_externo: p.numero_externo,
    feito_em: p.feito_em,
    valor_total: Number(p.valor_total),
    forma_pagamento: p.forma_pagamento,
    canal: p.canal,
    observacoes: p.observacoes,
    cancelado: p.cancelado,
    endereco_entrega: p.endereco_entrega,
    frete: Number(p.frete),
    desconto: Number(p.desconto),
    lote_importacao: p.lote_importacao,
    importado_em: p.importado_em,
    itens: (p.pedido_itens_importados ?? []).map((i) => ({
      produto_nome: i.produto_nome,
      quantidade: Number(i.quantidade),
      preco_unitario: Number(i.preco_unitario),
    })),
  }));
}
