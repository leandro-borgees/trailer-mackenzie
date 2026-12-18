import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getPedidosAdmin } from "@/lib/data/pedidos";
import { contasParaNome, getIntegracoesDaLoja } from "@/lib/data/integracoes";
import { HistoricoView } from "./HistoricoView";

export default async function GestaoPedidosHistorico({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [pedidos, integracoes] = await Promise.all([getPedidosAdmin(loja.id), getIntegracoesDaLoja(loja.id)]);
  return <HistoricoView nomeLoja={loja.nome} pedidos={pedidos} contas={contasParaNome(integracoes)} />;
}
