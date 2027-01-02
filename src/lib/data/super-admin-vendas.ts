import { modoDemo } from "@/lib/mock/demo/modo";

export interface ResumoLoja {
  lojaId: string;
  nome: string;
  slug: string;
  ativa: boolean;
  pedidos: number;
  faturamento: number;
  ticketMedio: number;
  ultimaVenda: string | null;
}

export interface DetalheLoja {
  pedidos: number;
  faturamento: number;
  mesAtual: { pedidos: number; faturamento: number };
  porDia: { dia: string; pedidos: number; faturamento: number }[];
  produtos: { nome: string; quantidade: number; receita: number }[];
  porOrigem: { origem: string; pedidos: number; receita: number }[];
  porMetodo: { metodo: string; pedidos: number; receita: number }[];
}

interface LinhaResumo {
  loja_id: string;
  nome: string;
  slug: string;
  ativa: boolean;
  pedidos: number | string;
  faturamento: number | string;
  ticket_medio: number | string;
  ultima_venda: string | null;
}

/** Vendas de todas as lojas (RPC `super_admin_resumo_lojas`, só is_super_admin; agrega no banco,
 * nunca traz linha de pedido nem dado de cliente). */
export async function getResumoVendasLojas(dias: number): Promise<ResumoLoja[]> {
  if (modoDemo) return [];
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("super_admin_resumo_lojas", { p_dias: dias });
  if (error) throw error;
  return ((data ?? []) as LinhaResumo[]).map((l) => ({
    lojaId: l.loja_id,
    nome: l.nome,
    slug: l.slug,
    ativa: l.ativa,
    pedidos: Number(l.pedidos),
    faturamento: Number(l.faturamento),
    ticketMedio: Number(l.ticket_medio),
    ultimaVenda: l.ultima_venda,
  }));
}

/** Detalhe de uma loja (mais vendidos, canal, forma de pagamento) — RPC `super_admin_detalhe_loja`. */
export async function getDetalheVendasLoja(lojaId: string, dias: number): Promise<DetalheLoja> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("super_admin_detalhe_loja", { p_loja_id: lojaId, p_dias: dias });
  if (error) throw error;
  const d = (data ?? {}) as {
    pedidos?: number;
    faturamento?: number;
    mes_atual?: { pedidos: number; faturamento: number };
    por_dia?: { dia: string; pedidos: number | string; faturamento: number | string }[];
    produtos?: { nome: string; quantidade: number; receita: number }[];
    por_origem?: { origem: string; pedidos: number; receita: number }[];
    por_metodo?: { metodo: string; pedidos: number; receita: number }[];
  };
  return {
    pedidos: Number(d.pedidos ?? 0),
    faturamento: Number(d.faturamento ?? 0),
    mesAtual: { pedidos: Number(d.mes_atual?.pedidos ?? 0), faturamento: Number(d.mes_atual?.faturamento ?? 0) },
    porDia: (d.por_dia ?? []).map((p) => ({ dia: p.dia, pedidos: Number(p.pedidos), faturamento: Number(p.faturamento) })),
    produtos: d.produtos ?? [],
    porOrigem: d.por_origem ?? [],
    porMetodo: d.por_metodo ?? [],
  };
}
