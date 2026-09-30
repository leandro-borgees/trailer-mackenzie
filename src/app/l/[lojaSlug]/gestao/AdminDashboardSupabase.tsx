"use client";

import { useState } from "react";
import { atualizarLojaAbertaSupabase } from "@/lib/data/loja-config-actions";
import { useToast } from "@/components/ui/toast/toast-context";
import { AdminDashboardView } from "./AdminDashboardView";
import type { DashboardStats } from "@/lib/data/dashboard";

export function AdminDashboardSupabase({
  lojaId,
  nomeLoja,
  abertoInicial,
  foraDoHorario,
  stats,
}: {
  lojaId: string;
  nomeLoja: string;
  abertoInicial: boolean;
  foraDoHorario: boolean;
  stats: DashboardStats;
}) {
  const [aberto, setAberto] = useState(abertoInicial);
  const { mostrarToast } = useToast();

  async function onToggleAberto() {
    const novoValor = !aberto;
    setAberto(novoValor);
    try {
      await atualizarLojaAbertaSupabase(lojaId, novoValor);
      mostrarToast(novoValor ? "Loja aberta pra pedidos" : "Loja fechada pra pedidos");
    } catch (e) {
      setAberto(!novoValor);
      console.error(e);
      mostrarToast("Não deu pra atualizar o status da loja. Tente de novo.", "erro");
    }
  }

  return <AdminDashboardView nomeLoja={nomeLoja} aberto={aberto} foraDoHorario={foraDoHorario && aberto} onToggleAberto={onToggleAberto} stats={stats} />;
}
