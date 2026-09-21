import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getPedidoComItens } from "@/lib/data/pedidos";
import { PedidoTrackingView } from "./PedidoTrackingView";
import { PedidoMockView } from "./PedidoMockView";

export default async function PedidoPage({ params }: { params: Promise<{ lojaSlug: string; id: string }> }) {
  const { lojaSlug, id } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  if (isSupabaseConfigured) {
    const pedido = await getPedidoComItens(id);
    if (!pedido || pedido.loja_id !== loja.id) notFound();
    return <PedidoTrackingView pedido={pedido} nomeLoja={loja.nome} />;
  }

  return <PedidoMockView id={id} nomeLoja={loja.nome} />;
}
