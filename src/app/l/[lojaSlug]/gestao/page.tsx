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
import { getConfigAbertura, getLojaDados } from "@/lib/data/loja-config";
import { Alertas } from "@/components/admin/visoes/Alertas";

export default async function AdminDashboard({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  const alertas = <Alertas lojaId={loja.id} lojaSlug={lojaSlug} />;

  if (isSupabaseConfigured) {
    const [stats, pedidos, disputas, dadosPico, produtos, dadosLoja, abertura] = await Promise.all([
      getDashboardStats(loja.id),
      // a mesma leitura da tela de Pedidos, pros indicadores baterem com o quadro
      getPedidosAdmin(loja.id),
      getDisputasPendentes(loja.id),
      getDadosPico(loja.id),
      getProdutos(loja.id),
      getLojaDados(loja.id),
      getConfigAbertura(loja.id),
    ]);
    const configurado = {
      cardapio: produtos.length > 0,
      // o banco guarda nulo até alguém salvar o horário
      horario: !!abertura.horario_funcionamento,
      endereco: !!(dadosLoja.endereco.logradouro && dadosLoja.endereco.numero),
    };
    return (
      <AdminDashboardSupabase
        lojaId={loja.id}
        nomeLoja={loja.nome}
        stats={stats}
        pedidos={pedidos}
        disputas={disputas}
        dadosPico={dadosPico}
        produtos={produtos.map(({ id, nome, imagem_url, disponivel_hoje }) => ({ id, nome, imagem_url, disponivel_hoje }))}
        alertas={alertas}
        configurado={configurado}
      />
    );
  }

  const [pedidos, disputas] = modoDemo ? await Promise.all([getPedidosAdmin(loja.id), getDisputasPendentes(loja.id)]) : [undefined, []];
  return <AdminDashboardMock alertas={alertas} nomeLoja={loja.nome} pedidosDemo={pedidos} vazio={modoDemo && vazia(loja.id)} disputasDemo={disputas} />;
}
