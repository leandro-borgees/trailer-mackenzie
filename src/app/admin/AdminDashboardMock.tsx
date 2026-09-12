"use client";

import { useState, useEffect, useMemo } from "react";
import { usePedidos } from "@/lib/pedidos/pedidos-store";
import { AdminDashboardView } from "./AdminDashboardView";
import type { DashboardStats } from "@/lib/data/dashboard";

const STORAGE_KEY = "trailler:loja-aberta";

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
    const hojeSP = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const pedidosHojeArr = pedidos.filter((p) => {
      if (p.status === "cancelado") return false;
      const dataPedidoSP = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
        new Date(p.criado_em),
      );
      return dataPedidoSP === hojeSP;
    });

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

    return { pedidosHoje, faturamentoHoje, ticketMedioHoje, produtoMaisVendidoHoje };
  }, [pedidos]);

  return <AdminDashboardView aberto={aberto} onToggleAberto={onToggleAberto} stats={stats} />;
}
