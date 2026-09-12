import type { PedidoItem } from "@/lib/types";

export interface DashboardStats {
  pedidosHoje: number;
  faturamentoHoje: number;
  ticketMedioHoje: number;
  produtoMaisVendidoHoje: string | null;
}

// "Hoje" no fuso da Vila Mackenzie (America/Sao_Paulo), não no fuso do
// servidor — mesmo motivo do FUSO fixo em src/lib/format.ts.
function inicioFimDoDiaSaoPaulo(): { inicio: string; fim: string } {
  const agora = new Date();
  const hojeSP = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(agora); // "YYYY-MM-DD"

  // America/Sao_Paulo é UTC-03:00 (sem horário de verão desde 2019).
  const inicio = `${hojeSP}T03:00:00.000Z`;
  const fimDate = new Date(`${hojeSP}T00:00:00.000Z`);
  fimDate.setUTCDate(fimDate.getUTCDate() + 1);
  const fim = `${fimDate.toISOString().slice(0, 10)}T03:00:00.000Z`;

  return { inicio, fim };
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { inicio, fim } = inicioFimDoDiaSaoPaulo();

  const { data: pedidos, error } = await supabase
    .from("pedidos")
    .select("id, valor_total")
    .neq("status", "cancelado")
    .gte("criado_em", inicio)
    .lt("criado_em", fim);
  if (error) throw error;

  const pedidosHoje = pedidos?.length ?? 0;
  const faturamentoHoje = (pedidos ?? []).reduce((soma, p) => soma + Number(p.valor_total), 0);
  const ticketMedioHoje = pedidosHoje > 0 ? faturamentoHoje / pedidosHoje : 0;

  let produtoMaisVendidoHoje: string | null = null;
  if (pedidosHoje > 0) {
    const ids = (pedidos ?? []).map((p) => p.id);
    const { data: itens, error: erroItens } = await supabase
      .from("pedido_itens")
      .select("nome_produto_no_momento, quantidade")
      .in("pedido_id", ids);
    if (erroItens) throw erroItens;

    const porProduto = new Map<string, number>();
    (itens as Pick<PedidoItem, "nome_produto_no_momento" | "quantidade">[] | null ?? []).forEach(
      (i) => {
        porProduto.set(
          i.nome_produto_no_momento,
          (porProduto.get(i.nome_produto_no_momento) ?? 0) + i.quantidade,
        );
      },
    );
    let melhorQtd = 0;
    for (const [nome, qtd] of porProduto) {
      if (qtd > melhorQtd) {
        melhorQtd = qtd;
        produtoMaisVendidoHoje = nome;
      }
    }
  }

  return { pedidosHoje, faturamentoHoje, ticketMedioHoje, produtoMaisVendidoHoje };
}
