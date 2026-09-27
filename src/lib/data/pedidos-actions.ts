"use client";

import type { ItemCarrinho } from "@/lib/cart/cart-context";
import type { PedidoAdmin, StatusPedido } from "@/lib/types";

export async function criarPedidoSupabase(lojaId: string, itens: ItemCarrinho[]): Promise<string> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { data, error } = await supabase.rpc("criar_pedido", {
    p_loja_id: lojaId,
    p_itens: itens.map((i) => ({
      produto_id: i.produto.id,
      tamanho_id: i.tamanho?.id ?? null,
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

/** Mesma consulta de src/lib/data/pedidos.ts (getPedidosAdmin), só que via
 * cliente do navegador — usada pra atualizar a lista sozinha quando chega
 * pedido novo em tempo real (Realtime não entrega itens/nome do cliente
 * juntos, então recarrega a lista inteira a cada mudança). */
export async function buscarPedidosAdminSupabase(lojaId: string): Promise<PedidoAdmin[]> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { data: pedidos, error } = await supabase
    .from("vw_pedidos_admin")
    .select("*")
    .eq("loja_id", lojaId)
    .order("criado_em", { ascending: false });
  if (error) throw error;
  if (!pedidos || pedidos.length === 0) return [];

  const ids = pedidos.map((p) => p.id);
  const clienteIds = [...new Set(pedidos.map((p) => p.cliente_id))];

  const [{ data: itens, error: erroItens }, { data: perfis, error: erroPerfis }] = await Promise.all([
    supabase.from("pedido_itens").select("*").in("pedido_id", ids),
    supabase.from("perfis").select("id, nome, sobrenome, celular").in("id", clienteIds),
  ]);
  if (erroItens) throw erroItens;
  if (erroPerfis) throw erroPerfis;

  const nomePorCliente = new Map((perfis ?? []).map((p) => [p.id, `${p.nome} ${p.sobrenome}`]));
  const celularPorCliente = new Map((perfis ?? []).map((p) => [p.id, p.celular as string | null]));

  return pedidos.map((p) => ({
    ...p,
    itens: (itens ?? []).filter((i) => i.pedido_id === p.id),
    cliente_nome: nomePorCliente.get(p.cliente_id) ?? "Cliente",
    cliente_celular: celularPorCliente.get(p.cliente_id) ?? null,
  }));
}
