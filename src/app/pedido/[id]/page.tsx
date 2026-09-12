import { notFound } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getPedidoComItens } from "@/lib/data/pedidos";
import { PedidoTrackingView } from "./PedidoTrackingView";
import { PedidoMockView } from "./PedidoMockView";

export default async function PedidoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  if (isSupabaseConfigured) {
    const pedido = await getPedidoComItens(id);
    if (!pedido) notFound();
    return <PedidoTrackingView pedido={pedido} />;
  }

  return <PedidoMockView id={id} />;
}
