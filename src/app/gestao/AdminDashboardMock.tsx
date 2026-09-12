"use client";

import { useState, useEffect, useMemo } from "react";
import { usePedidos } from "@/lib/pedidos/pedidos-store";
import { AdminDashboardView } from "./AdminDashboardView";
import type { DashboardStats, VendaDoDia } from "@/lib/data/dashboard";

const STORAGE_KEY = "trailler:loja-aberta";
const FUSO = "America/Sao_Paulo";
const diasSemana = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function dataSP(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(date);
}

export function AdminDashboardMock() {
  const { pedidos } = usePedidos();
  const [aberto, setAberto] = useState(true);

  useEffect(() => {
    try {
      const salvo = window.localStorage.getItem(STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- carrega o estado salvo só depois da hidratação, de propósito (evita mismatch de SSR)
      if (salvo !== null) setAberto(salvo === "true");
    } catch {
      // sem persistência — segue com "aberta" por padrão.
    }
  }, []);

  function onToggleAberto() {
    setAberto((atual) => {
      const novo = !atual;
      try {
        window.localStorage.setItem(STORAGE_KEY, String(novo));
      } catch {
        // idem.
      }
      return novo;
    });
  }

  const stats = useMemo<DashboardStats>(() => {
    const hojeSP = dataSP(new Date());
    // só pedidos com pagamento confirmado contam como faturamento.
    const naoCancelados = pedidos.filter(
      (p) => p.status === "recebido" || p.status === "em_preparo" || p.status === "finalizado",
    );

    const pedidosHojeArr = naoCancelados.filter((p) => dataSP(new Date(p.criado_em)) === hojeSP);
    const faturamentoHoje = pedidosHojeArr.reduce((soma, p) => soma + p.valor_total, 0);
    const pedidosHoje = pedidosHojeArr.length;
    const ticketMedioHoje = pedidosHoje > 0 ? faturamentoHoje / pedidosHoje : 0;

    const porProduto = new Map<string, number>();
    pedidosHojeArr.forEach((p) =>
      p.itens.forEach((i) => {
        porProduto.set(i.nome_produto_no_momento, (porProduto.get(i.nome_produto_no_momento) ?? 0) + i.quantidade);
      }),
    );
    let produtoMaisVendidoHoje: string | null = null;
    let melhorQtd = 0;
    for (const [nome, qtd] of porProduto) {
      if (qtd > melhorQtd) {
        melhorQtd = qtd;
        produtoMaisVendidoHoje = nome;
      }
    }

    const pedidosEmAberto = pedidos.filter((p) => p.status === "recebido" || p.status === "em_preparo").length;

    const porDia = new Map<string, number>();
    const hoje = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(hoje);
      d.setDate(d.getDate() - i);
      porDia.set(dataSP(d), 0);
    }
    naoCancelados.forEach((p) => {
      const dia = dataSP(new Date(p.criado_em));
      if (porDia.has(dia)) porDia.set(dia, (porDia.get(dia) ?? 0) + p.valor_total);
    });
    const vendas7Dias: VendaDoDia[] = [...porDia.entries()].map(([data, total]) => {
      const [ano, mes, dia] = data.split("-").map(Number);
      return { data, dia: diasSemana[new Date(ano, mes - 1, dia).getDay()], total };
    });

    return { pedidosHoje, faturamentoHoje, ticketMedioHoje, produtoMaisVendidoHoje, pedidosEmAberto, vendas7Dias };
  }, [pedidos]);

  return <AdminDashboardView aberto={aberto} onToggleAberto={onToggleAberto} stats={stats} />;
}
