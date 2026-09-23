export interface Transacao {
  id: string;
  pedido_id: string;
  valor: number;
  taxa_gateway: number;
  valor_liquido: number;
  gateway: string;
  metodo: string | null;
  status: string;
  criado_em: string;
}

// transacoes é mantida por trigger em pedidos (trg_sincroniza_cliente_e_transacao)
// — um registro por pedido pago, nunca escrita direto pela aplicação.
export async function getTransacoesAdmin(lojaId: string, limite = 50): Promise<Transacao[]> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("transacoes")
    .select("id, pedido_id, valor, taxa_gateway, valor_liquido, gateway, metodo, status, criado_em")
    .eq("loja_id", lojaId)
    .order("criado_em", { ascending: false })
    .limit(limite);
  if (error) throw error;

  return data ?? [];
}
