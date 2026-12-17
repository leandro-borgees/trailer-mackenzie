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
  /** venda aprovada cuja taxa o gateway ainda não informou */
  taxa_pendente?: boolean;
  /** pedido pago e cancelado por falta de estoque: se o dinheiro já voltou pro cliente */
  estorno_status?: "pendente" | "feito" | null;
}

// transacoes é mantida por trigger em pedidos (trg_sincroniza_cliente_e_transacao)
// — um registro por pedido pago, nunca escrita direto pela aplicação.
export async function getTransacoesAdmin(lojaId: string, limite = 5000): Promise<Transacao[]> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  // o Supabase corta cada consulta em 1000 linhas: busca em páginas até o limite
  const PAGINA = 1000;
  const todas: Transacao[] = [];
  while (todas.length < limite) {
    const { data, error } = await supabase
      .from("transacoes")
      .select("id, pedido_id, valor, taxa_gateway, valor_liquido, gateway, metodo, status, criado_em, taxa_pendente, estorno_status")
      .eq("loja_id", lojaId)
      .order("criado_em", { ascending: false })
      .order("id", { ascending: false })
      .range(todas.length, todas.length + PAGINA - 1);
    if (error) throw error;
    todas.push(...((data ?? []) as Transacao[]));
    if (!data || data.length < PAGINA) break;
  }
  return todas.slice(0, limite);
}
