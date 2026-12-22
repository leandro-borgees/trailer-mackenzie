import { modoDemo } from "@/lib/mock/demo/modo";
import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getPedidosAdmin } from "@/lib/data/pedidos";
import { getDisputasPendentes } from "@/lib/data/disputas";
import { contasParaNome, getIntegracoesDaLoja } from "@/lib/data/integracoes";
import { moduloIfoodAtivo } from "@/lib/ifood/modulos";
import { AdminPedidosSupabase } from "./AdminPedidosSupabase";
import { AdminPedidosMock } from "./AdminPedidosMock";

export default async function AdminPedidos({
  params,
  searchParams,
}: {
  params: Promise<{ lojaSlug: string }>;
  searchParams: Promise<{ [chave: string]: string | string[] | undefined }>;
}) {
  const { lojaSlug } = await params;
  // atalhos vindos dos indicadores do Dashboard
  const { foco, filtro } = await searchParams;
  const atalho = foco === "atencao" ? ("atencao" as const) : filtro === "coleta" ? ("coleta" as const) : filtro === "expedicao" ? ("expedicao" as const) : null;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  if (isSupabaseConfigured) {
    const [pedidos, disputas, integracoes] = await Promise.all([getPedidosAdmin(loja.id), getDisputasPendentes(loja.id), getIntegracoesDaLoja(loja.id)]);
    return <AdminPedidosSupabase lojaId={loja.id} nomeLoja={loja.nome} pedidosIniciais={pedidos} disputasIniciais={disputas} atalho={atalho} contas={contasParaNome(integracoes)} entregaIfood={moduloIfoodAtivo("shipping") && integracoes.some((c) => c.provedor === "ifood" && c.status === "conectada")} />;
  }

  const demo = modoDemo
    ? {
        pedidos: await getPedidosAdmin(loja.id),
        disputas: await getDisputasPendentes(loja.id),
        contas: (await import("@/lib/mock/demo/pedidos")).demoContas,
      }
    : undefined;
  return <AdminPedidosMock nomeLoja={loja.nome} atalho={atalho} demo={demo} />;
}
