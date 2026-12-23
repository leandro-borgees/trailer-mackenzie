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
import { getProdutos } from "@/lib/data/produtos";
import { Alertas } from "@/components/admin/visoes/Alertas";
import { PainelDesempenho, type BuscaDesempenho } from "@/components/admin/visoes/PainelDesempenho";

export default async function AdminDashboard({ params, searchParams }: { params: Promise<{ lojaSlug: string }>; searchParams: Promise<BuscaDesempenho> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  const periodo = (
    <>
      <Alertas lojaId={loja.id} lojaSlug={lojaSlug} />
      <PainelDesempenho lojaId={loja.id} q={await searchParams} />
    </>
  );

  if (isSupabaseConfigured) {
    const [stats, pedidos, disputas, dadosPico, produtos] = await Promise.all([
      getDashboardStats(loja.id),
      // a mesma leitura da tela de Pedidos, pros indicadores baterem com o quadro
      getPedidosAdmin(loja.id),
      getDisputasPendentes(loja.id),
      getDadosPico(loja.id),
      getProdutos(loja.id),
    ]);
    return (
      <AdminDashboardSupabase
        lojaId={loja.id}
        nomeLoja={loja.nome}
        stats={stats}
        pedidos={pedidos}
        disputas={disputas}
        dadosPico={dadosPico}
        produtos={produtos.map(({ id, nome, imagem_url, disponivel_hoje }) => ({ id, nome, imagem_url, disponivel_hoje }))}
        periodo={periodo}
      />
    );
  }

  const [pedidos, disputas] = modoDemo ? await Promise.all([getPedidosAdmin(loja.id), getDisputasPendentes(loja.id)]) : [undefined, []];
  return <AdminDashboardMock periodo={periodo} nomeLoja={loja.nome} pedidosDemo={pedidos} vazio={modoDemo && vazia(loja.id)} disputasDemo={disputas} />;
}
