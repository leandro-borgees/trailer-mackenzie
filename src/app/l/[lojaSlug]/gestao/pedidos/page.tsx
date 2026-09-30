import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getPedidosAdmin } from "@/lib/data/pedidos";
import { getDisputasPendentes } from "@/lib/data/disputas";
import { AdminPedidosSupabase } from "./AdminPedidosSupabase";
import { AdminPedidosMock } from "./AdminPedidosMock";

export default async function AdminPedidos({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  if (isSupabaseConfigured) {
    const [pedidos, disputas] = await Promise.all([getPedidosAdmin(loja.id), getDisputasPendentes(loja.id)]);
    return <AdminPedidosSupabase lojaId={loja.id} nomeLoja={loja.nome} pedidosIniciais={pedidos} disputasIniciais={disputas} />;
  }

  return <AdminPedidosMock nomeLoja={loja.nome} />;
}
