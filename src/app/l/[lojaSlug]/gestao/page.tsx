import { modoDemo, vazia } from "@/lib/mock/demo/modo";
import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getDashboardStats } from "@/lib/data/dashboard";
import { AdminDashboardSupabase } from "./AdminDashboardSupabase";
import { AdminDashboardMock } from "./AdminDashboardMock";
import { getPedidosAdmin } from "@/lib/data/pedidos";
import { getDisputasPendentes } from "@/lib/data/disputas";
import { getDadosPico } from "@/lib/data/pico";

export default async function AdminDashboard({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  if (isSupabaseConfigured) {
    const [stats, pedidos, disputas, dadosPico] = await Promise.all([
      getDashboardStats(loja.id),
      // a mesma leitura da tela de Pedidos, pros indicadores baterem com o quadro
      getPedidosAdmin(loja.id),
      getDisputasPendentes(loja.id),
      getDadosPico(loja.id),
    ]);
    return (
      <AdminDashboardSupabase
        lojaId={loja.id}
        nomeLoja={loja.nome}
        stats={stats}
        pedidos={pedidos}
        disputas={disputas}
        dadosPico={dadosPico}
      />
    );
  }

  const [pedidos, disputas] = modoDemo ? await Promise.all([getPedidosAdmin(loja.id), getDisputasPendentes(loja.id)]) : [undefined, []];
  return <AdminDashboardMock nomeLoja={loja.nome} pedidosDemo={pedidos} vazio={modoDemo && vazia(loja.id)} disputasDemo={disputas} />;
}
