"use client";

import type { ItemCarrinho } from "@/lib/cart/cart-context";
import type { StatusPedido } from "@/lib/types";

export async function criarPedidoSupabase(itens: ItemCarrinho[]): Promise<string> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { data, error } = await supabase.rpc("criar_pedido", {
    p_itens: itens.map((i) => ({
      produto_id: i.produto.id,
      quantidade: i.quantidade,
      observacoes: i.observacoes.trim() || null,
    })),
  });
  if (error) throw error;
  return data as string;
}

export async function avancarStatusSupabase(pedidoId: string, novoStatus: StatusPedido): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { error } = await supabase.rpc("atualizar_status_pedido", {
    p_id: pedidoId,
    p_novo_status: novoStatus,
  });
  if (error) throw error;
}
