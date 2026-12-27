import { modoDemo } from "@/lib/mock/demo/modo";

export interface CupomCodigo {
  id: string;
  codigo: string;
  tipo: "valor" | "percentual" | "frete" | "brinde";
  produto_id: string | null;
  so_primeira_compra: boolean;
  no_cardapio: boolean;
  valor: number;
  minimo_produtos: number;
  expira_em: string;
  limite_total: number | null;
  limite_por_cliente: number;
  ativo: boolean;
  usados: number;
}

/** null = as tabelas ainda não existem. */
export async function getCupomCodigos(lojaId: string): Promise<CupomCodigo[] | null> {
  if (modoDemo) return [];
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("cupom_codigos")
    .select("id, codigo, tipo, valor, minimo_produtos, expira_em, limite_total, limite_por_cliente, ativo, produto_id, so_primeira_compra, no_cardapio, cupom_codigo_usos(pedidos(status, cupom_desconto))")
    .eq("loja_id", lojaId)
    .order("criado_em", { ascending: false });
  if (error) {
    console.error("cupom_codigos:", error.message);
    return null;
  }
  type Linha = Omit<CupomCodigo, "usados"> & { cupom_codigo_usos: { pedidos: { status: string; cupom_desconto: number } | null }[] };
  return (data as unknown as Linha[]).map(({ cupom_codigo_usos, ...c }) => ({
    ...c,
    valor: Number(c.valor),
    minimo_produtos: Number(c.minimo_produtos),
    // mostra só o que já foi pago
    usados: cupom_codigo_usos.filter((u) => u.pedidos && Number(u.pedidos.cupom_desconto) > 0 && !["cancelado", "aguardando_pagamento"].includes(u.pedidos.status)).length,
  }));
}
