"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useParams } from "next/navigation";
import { VisaoDoTurno } from "@/components/admin/dashboard/VisaoDoTurno";
import { contagemSupabase } from "@/lib/data/contagem-client";
import { buscarPedidosAdminSupabase } from "@/lib/data/pedidos-actions";
import { buscarDisputasPendentesSupabase } from "@/lib/data/disputas-client";
import type { DadosPico } from "@/lib/data/pico";
import type { Disputa, PedidoAdmin } from "@/lib/types";
import type { ProdutoDoResumo } from "@/components/admin/dashboard/ResumoDoDia";
import { AdminDashboardView } from "./AdminDashboardView";
import type { DashboardStats } from "@/lib/data/dashboard";

export function AdminDashboardSupabase({
  lojaId,
  nomeLoja,
  stats,
  pedidos,
  disputas,
  dadosPico,
  produtos,
  alertas,
  configurado,
}: {
  configurado: { cardapio: boolean; horario: boolean; endereco: boolean };
  produtos: ProdutoDoResumo[];
  alertas: ReactNode;
  pedidos: PedidoAdmin[];
  disputas: Disputa[];
  dadosPico: DadosPico;
  lojaId: string;
  nomeLoja: string;
  stats: DashboardStats;
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [agoraInicial] = useState(() => Date.now());
  const contagem = useMemo(() => contagemSupabase(lojaId), [lojaId]);
  const recarregar = useCallback(async () => {
    const [p, d] = await Promise.all([buscarPedidosAdminSupabase(lojaId), buscarDisputasPendentesSupabase(lojaId)]);
    return { pedidos: p, disputas: d };
  }, [lojaId]);

  return (
    <AdminDashboardView
      nomeLoja={nomeLoja}
      stats={stats}
      alertas={alertas}
      configurado={configurado}
      turno={(encaixes) => (
        <VisaoDoTurno {...encaixes} produtos={produtos} lojaSlug={lojaSlug} pedidosIniciais={pedidos} disputasIniciais={disputas} recarregar={recarregar} dados={dadosPico} agoraInicial={agoraInicial} contagem={contagem} />
      )}
    />
  );
}
