import { modoDemo } from "@/lib/mock/demo/modo";
import { notFound } from "next/navigation";
import { requireCliente } from "@/lib/data/perfil";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getPedidosDoCliente } from "@/lib/data/pedidos";
import { viewportCliente } from "@/components/cliente/viewport";
import { MeusPedidosView } from "./MeusPedidosView";
import { MeusPedidosMock } from "./MeusPedidosMock";

export const viewport = viewportCliente;

export default async function MeusPedidos({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const perfil = await requireCliente(lojaSlug);

  if (isSupabaseConfigured || modoDemo) {
    const pedidos = await getPedidosDoCliente(perfil.id, loja.id);
    return <MeusPedidosView pedidos={pedidos} nomeLoja={loja.nome} />;
  }

  return <MeusPedidosMock clienteId={perfil.id} nomeLoja={loja.nome} />;
}
