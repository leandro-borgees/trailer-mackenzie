"use client";

import { useState } from "react";
import { atualizarLojaAbertaSupabase } from "@/lib/data/loja-config-actions";
import { AdminDashboardView } from "./AdminDashboardView";
import type { DashboardStats } from "@/lib/data/dashboard";

export function AdminDashboardSupabase({
  abertoInicial,
  stats,
}: {
  abertoInicial: boolean;
  stats: DashboardStats;
}) {
  const [aberto, setAberto] = useState(abertoInicial);

  async function onToggleAberto() {
    const novoValor = !aberto;
    setAberto(novoValor);
    try {
      await atualizarLojaAbertaSupabase(novoValor);
    } catch (e) {
      setAberto(!novoValor);
      console.error(e);
      alert("Não deu pra atualizar o status da loja. Tente de novo.");
    }
  }

  return <AdminDashboardView aberto={aberto} onToggleAberto={onToggleAberto} stats={stats} />;
}
