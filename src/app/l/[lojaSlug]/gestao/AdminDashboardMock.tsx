"use client";

import { useState, useMemo } from "react";
import type { ReactNode } from "react";
import { usePedidos } from "@/lib/pedidos/pedidos-store";
import { useParams } from "next/navigation";
import { AdminDashboardView } from "./AdminDashboardView";
import { VisaoDoTurno } from "@/components/admin/dashboard/VisaoDoTurno";
import { demonstracaoDoTurno } from "@/lib/mock/pico";
import type { DashboardStats, PeriodoStats, VendaDoDia } from "@/lib/data/dashboard";
import type { Disputa, PedidoAdmin } from "@/lib/types";
import { produtosMock } from "@/lib/mock/produtos";

const FUSO = "America/Sao_Paulo";
const diasSemana = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function dataSP(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(date);
}

function statsParaFaixa(pedidos: PedidoAdmin[], inicio: Date, fim: Date): PeriodoStats {
  const doPeriodo = pedidos.filter((p) => {
    const d = new Date(p.criado_em);
    return d >= inicio && d < fim;
  });
  const faturamento = doPeriodo.reduce((s, p) => s + p.valor_total, 0);
  const pedidosCount = doPeriodo.length;
  const ticketMedio = pedidosCount > 0 ? faturamento / pedidosCount : 0;

  const porProduto = new Map<string, number>();
  doPeriodo.forEach((p) =>
    p.itens.forEach((i) => porProduto.set(i.nome_produto_no_momento, (porProduto.get(i.nome_produto_no_momento) ?? 0) + i.quantidade)),
  );
  let produtoMaisVendido: string | null = null;
  let melhorQtd = 0;
  for (const [nome, qtd] of porProduto) {
    if (qtd > melhorQtd) {
      melhorQtd = qtd;
      produtoMaisVendido = nome;
    }
  }
  return { pedidos: pedidosCount, faturamento, ticketMedio, produtoMaisVendido };
}

export function AdminDashboardMock({ nomeLoja, pedidosDemo, disputasDemo = [], vazio, alertas }: { nomeLoja: string; vazio?: boolean; pedidosDemo?: PedidoAdmin[]; disputasDemo?: Disputa[]; alertas?: ReactNode }) {
  const store = usePedidos();
  const pedidos = pedidosDemo ?? store.pedidos;
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [demo] = useState(() => demonstracaoDoTurno(Date.now()));
  // capturado uma vez (não Date.now() direto no cálculo memoizado, que o
  // lint de pureza do React rejeita dentro de useMemo).
  const [agora] = useState(() => new Date());

  const stats = useMemo<DashboardStats>(() => {
    const pagos = pedidos.filter((p) => p.status === "recebido" || p.status === "em_preparo" || p.status === "finalizado" || p.status === "retirado");
    const hojeStr = dataSP(agora);
    const [ano, mes, dia] = hojeStr.split("-").map(Number);
    const inicioHoje = new Date(Date.UTC(ano, mes - 1, dia, 3, 0, 0));
    const addDias = (d: Date, n: number) => {
      const nova = new Date(d);
      nova.setUTCDate(nova.getUTCDate() + n);
      return nova;
    };
    const fimHoje = addDias(inicioHoje, 1);

    const periodos: DashboardStats["periodos"] = {
      hoje: {
        atual: statsParaFaixa(pagos, inicioHoje, fimHoje),
        anterior: statsParaFaixa(pagos, addDias(inicioHoje, -1), inicioHoje),
      },
      "7dias": {
        atual: statsParaFaixa(pagos, addDias(inicioHoje, -6), fimHoje),
        anterior: statsParaFaixa(pagos, addDias(inicioHoje, -13), addDias(inicioHoje, -6)),
      },
      "30dias": {
        atual: statsParaFaixa(pagos, addDias(inicioHoje, -29), fimHoje),
        anterior: statsParaFaixa(pagos, addDias(inicioHoje, -59), addDias(inicioHoje, -29)),
      },
    };

    const abertos = pedidos
      .filter((p) => p.status === "recebido" || p.status === "em_preparo")
      .sort((a, b) => a.criado_em.localeCompare(b.criado_em));
    const pedidosEmAberto = {
      quantidade: abertos.length,
      valorTotal: abertos.reduce((s, p) => s + p.valor_total, 0),
      maisAntigoMinutos:
        abertos.length > 0 ? Math.max(0, Math.round((agora.getTime() - new Date(abertos[0].criado_em).getTime()) / 60000)) : null,
    };

    const porDia = new Map<string, number>();
    for (let i = 6; i >= 0; i--) porDia.set(dataSP(addDias(inicioHoje, -i)), 0);
    pagos.forEach((p) => {
      const d = dataSP(new Date(p.criado_em));
      if (porDia.has(d)) porDia.set(d, (porDia.get(d) ?? 0) + p.valor_total);
    });
    const vendas7Dias: VendaDoDia[] = [...porDia.entries()].map(([data, total]) => {
      const [a, m, dd] = data.split("-").map(Number);
      return { data, dia: diasSemana[new Date(a, m - 1, dd).getDay()], total };
    });

    return {
      periodos,
      pedidosEmAberto,
      vendas7Dias,
      clientes: { total: 0, novos30Dias: 0, recorrentes: 0 },
      cardapio: pedidosDemo && !vazio
        ? { ativos: produtosMock.length, disponiveisHoje: produtosMock.filter((p) => p.disponivel_hoje).length, indisponiveis: produtosMock.filter((p) => !p.disponivel_hoje).map((p) => p.nome) }
        : { ativos: 0, disponiveisHoje: 0, indisponiveis: [] },
    };
  }, [pedidos, agora, pedidosDemo, vazio]);

  return (
    <AdminDashboardView
      alertas={alertas}
      configurado={vazio ? { cardapio: false, horario: false, endereco: false } : { cardapio: true, horario: true, endereco: true }}
      nomeLoja={nomeLoja}
      stats={stats}
      turno={(encaixes) => vazio ? <>{encaixes.cabecalho}{encaixes.alertas}{encaixes.substituto}</> : (
        <VisaoDoTurno {...encaixes} produtos={produtosMock} demonstracao lojaSlug={lojaSlug} pedidosIniciais={pedidosDemo ?? store.pedidosAdmin()} disputasIniciais={disputasDemo} dados={demo.dados} agoraInicial={demo.agora} contagem={demo.contagem} />
      )}
    />
  );
}
