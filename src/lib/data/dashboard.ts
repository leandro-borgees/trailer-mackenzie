import type { PedidoItem } from "@/lib/types";

export interface VendaDoDia {
  data: string; // YYYY-MM-DD (fuso America/Sao_Paulo)
  dia: string; // "dom", "seg", ...
  total: number;
}

export interface DashboardStats {
  pedidosHoje: number;
  faturamentoHoje: number;
  ticketMedioHoje: number;
  produtoMaisVendidoHoje: string | null;
  pedidosEmAberto: number;
  vendas7Dias: VendaDoDia[];
}

const FUSO = "America/Sao_Paulo";
const diasSemana = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function dataSP(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(date); // "YYYY-MM-DD"
}

// America/Sao_Paulo é UTC-03:00 fixo (sem horário de verão desde 2019) —
// por isso dá pra montar o instante UTC de "00:00 em SP" só somando 3h.
function inicioDoDiaSPemUTC(dataYYYYMMDD: string): Date {
  return new Date(`${dataYYYYMMDD}T03:00:00.000Z`);
}

function nomeDiaSemana(dataYYYYMMDD: string): string {
  const [ano, mes, dia] = dataYYYYMMDD.split("-").map(Number);
  return diasSemana[new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay()];
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const hoje = dataSP(new Date());
  const inicioHoje = inicioDoDiaSPemUTC(hoje);
  const fimHoje = new Date(inicioHoje);
  fimHoje.setUTCDate(fimHoje.getUTCDate() + 1);

  const seteDiasAtras = new Date(inicioHoje);
  seteDiasAtras.setUTCDate(seteDiasAtras.getUTCDate() - 6);

  const [{ data: pedidosSemana, error }, { count: pedidosEmAberto, error: erroAbertos }] = await Promise.all([
    supabase
      .from("pedidos")
      .select("id, valor_total, criado_em")
      // só pedidos com pagamento confirmado contam como faturamento —
      // "aguardando_pagamento" ainda não é uma venda de verdade.
      .in("status", ["recebido", "em_preparo", "finalizado"])
      .gte("criado_em", seteDiasAtras.toISOString())
      .lt("criado_em", fimHoje.toISOString()),
    supabase
      .from("pedidos")
      .select("id", { count: "exact", head: true })
      .in("status", ["recebido", "em_preparo"]),
  ]);
  if (error) throw error;
  if (erroAbertos) throw erroAbertos;

  const porDia = new Map<string, number>();
  for (let i = 0; i < 7; i++) {
    const d = new Date(seteDiasAtras);
    d.setUTCDate(d.getUTCDate() + i);
    porDia.set(dataSP(d), 0);
  }

  const pedidosHojeArr = (pedidosSemana ?? []).filter((p) => dataSP(new Date(p.criado_em)) === hoje);

  (pedidosSemana ?? []).forEach((p) => {
    const dia = dataSP(new Date(p.criado_em));
    porDia.set(dia, (porDia.get(dia) ?? 0) + Number(p.valor_total));
  });

  const vendas7Dias: VendaDoDia[] = [...porDia.entries()].map(([data, total]) => ({
    data,
    dia: nomeDiaSemana(data),
    total,
  }));

  const pedidosHoje = pedidosHojeArr.length;
  const faturamentoHoje = pedidosHojeArr.reduce((soma, p) => soma + Number(p.valor_total), 0);
  const ticketMedioHoje = pedidosHoje > 0 ? faturamentoHoje / pedidosHoje : 0;

  let produtoMaisVendidoHoje: string | null = null;
  if (pedidosHoje > 0) {
    const ids = pedidosHojeArr.map((p) => p.id);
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

  return {
    pedidosHoje,
    faturamentoHoje,
    ticketMedioHoje,
    produtoMaisVendidoHoje,
    pedidosEmAberto: pedidosEmAberto ?? 0,
    vendas7Dias,
  };
}
