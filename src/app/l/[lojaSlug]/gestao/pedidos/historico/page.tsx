import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getPedidosAdmin } from "@/lib/data/pedidos";
import { HistoricoView } from "./HistoricoView";

export default async function GestaoPedidosHistorico({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const pedidos = await getPedidosAdmin(loja.id);
  return <HistoricoView nomeLoja={loja.nome} pedidos={pedidos} />;
}
