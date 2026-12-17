"use client";

import { useCallback, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { VisaoDoTurno } from "@/components/admin/dashboard/VisaoDoTurno";
import { contagemSupabase } from "@/lib/data/contagem-client";
import { buscarPedidosAdminSupabase } from "@/lib/data/pedidos-actions";
import { buscarDisputasPendentesSupabase } from "@/lib/data/disputas-client";
import type { DadosPico } from "@/lib/data/pico";
import type { Disputa, PedidoAdmin } from "@/lib/types";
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
  pedidos,
  disputas,
  dadosPico,
}: {
  pedidos: PedidoAdmin[];
  disputas: Disputa[];
  dadosPico: DadosPico;
  lojaId: string;
  nomeLoja: string;
  abertoInicial: boolean;
  foraDoHorario: boolean;
  stats: DashboardStats;
}) {
  const [aberto, setAberto] = useState(abertoInicial);
  const { mostrarToast } = useToast();
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [agoraInicial] = useState(() => Date.now());
  const contagem = useMemo(() => contagemSupabase(lojaId), [lojaId]);
  const recarregar = useCallback(async () => {
    const [p, d] = await Promise.all([buscarPedidosAdminSupabase(lojaId), buscarDisputasPendentesSupabase(lojaId)]);
    return { pedidos: p, disputas: d };
  }, [lojaId]);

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

  return (
    <AdminDashboardView nomeLoja={nomeLoja} aberto={aberto} foraDoHorario={foraDoHorario && aberto} onToggleAberto={onToggleAberto} stats={stats}
      topo={
        <VisaoDoTurno lojaSlug={lojaSlug} pedidosIniciais={pedidos} disputasIniciais={disputas} recarregar={recarregar} dados={dadosPico} agoraInicial={agoraInicial} contagem={contagem} />
      }
    />
  );
}
