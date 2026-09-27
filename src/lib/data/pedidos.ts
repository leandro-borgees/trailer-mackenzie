import type { PedidoComItens, PedidoAdmin, PedidoItem, StatusPedido } from "@/lib/types";

interface PedidoRow {
  id: string;
  cliente_id: string;
  status: StatusPedido;
  valor_total: number;
  pagamento_gateway: string;
  pagamento_metodo: "pix" | "debito" | "credito" | null;
  pagamento_referencia: string | null;
  criado_em: string;
  atualizado_em: string;
  pedido_itens?: PedidoItem[];
}

export async function getPedidoComItens(id: string): Promise<PedidoComItens | null> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const [{ data: pedido, error }, { data: itens, error: erroItens }] = await Promise.all([
    supabase.from("pedidos").select("*").eq("id", id).maybeSingle(),
    supabase.from("pedido_itens").select("*").eq("pedido_id", id),
  ]);
  if (error) throw error;
  if (!pedido) return null;
  if (erroItens) throw erroItens;

  return { ...pedido, itens: itens ?? [] };
}

export async function getPedidosDoCliente(clienteId: string, lojaId: string): Promise<PedidoComItens[]> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("pedidos")
    .select("*, pedido_itens(*)")
    .eq("cliente_id", clienteId)
    .eq("loja_id", lojaId)
    .order("criado_em", { ascending: false });
  if (error) throw error;

  return (data as PedidoRow[] | null ?? []).map((p) => ({ ...p, itens: p.pedido_itens ?? [] }));
}

export async function getPedidosAdmin(lojaId: string): Promise<PedidoAdmin[]> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  // vw_pedidos_admin é uma view (só pedidos já pagos) — busca em passos
  // separados em vez de nested select, pra não depender de como o PostgREST
  // infere relacionamentos através de uma view.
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
