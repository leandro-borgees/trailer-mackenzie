export interface ClienteAdmin {
  cliente_id: string;
  pedidos: number;
  total_gasto: number;
  primeiro_pedido_em: string;
  ultimo_pedido_em: string;
}

// clientes_loja é mantida por trigger em pedidos (trg_sincroniza_cliente_e_transacao)
// — nunca escrita direto pela aplicação.
export async function getClientesAdmin(lojaId: string): Promise<(ClienteAdmin & { nome: string; celular: string })[]> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const { data: clientes, error } = await supabase
    .from("clientes_loja")
    .select("cliente_id, pedidos, total_gasto, primeiro_pedido_em, ultimo_pedido_em")
    .eq("loja_id", lojaId)
    .order("ultimo_pedido_em", { ascending: false });
  if (error) throw error;
  if (!clientes || clientes.length === 0) return [];

  const { data: perfis, error: erroPerfis } = await supabase
    .from("perfis")
    .select("id, nome, sobrenome, celular")
    .in("id", clientes.map((c) => c.cliente_id));
  if (erroPerfis) throw erroPerfis;

  const perfilPorId = new Map((perfis ?? []).map((p) => [p.id, p]));

  return clientes.map((c) => {
    const perfil = perfilPorId.get(c.cliente_id);
    return { ...c, nome: perfil ? `${perfil.nome} ${perfil.sobrenome}` : "Cliente", celular: perfil?.celular ?? "" };
  });
}
