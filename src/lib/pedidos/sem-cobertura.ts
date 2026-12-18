import type { SupabaseClient } from "@supabase/supabase-js";

/** Pedidos cuja baixa deixou saldo negativo (pedido de fora já aceito sem estoque suficiente). Deriva do livro de estoque:
 * o pedido é mantido e a divergência aparece. Informação extra: se a leitura falhar, a fila segue sem ela. */
export async function lerSemCobertura(supabase: SupabaseClient, pedidoIds: string[]): Promise<{ pedido_id: string; nome: string }[]> {
  if (pedidoIds.length === 0) return [];
  const consulta = (tabela: "estoque_movimentos" | "ingrediente_movimentos", relacao: "produtos" | "ingredientes") =>
    supabase.from(tabela).select(`pedido_id, ${relacao}(nome)`).in("pedido_id", pedidoIds).in("tipo", ["venda", "regularizacao"]).lt("saldo_depois", 0);
  const [prontos, insumos] = await Promise.all([consulta("estoque_movimentos", "produtos"), consulta("ingrediente_movimentos", "ingredientes")]);
  const linhas = [...(prontos.data ?? []), ...(insumos.data ?? [])] as unknown as Record<string, unknown>[];
  return linhas.map((l) => ({
    pedido_id: l.pedido_id as string,
    nome: ((l.produtos ?? l.ingredientes) as { nome: string } | null)?.nome ?? "item",
  }));
}
