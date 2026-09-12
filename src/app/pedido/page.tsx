import { requireCliente } from "@/lib/data/perfil";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getPedidosDoCliente } from "@/lib/data/pedidos";
import { MeusPedidosView } from "./MeusPedidosView";
import { MeusPedidosMock } from "./MeusPedidosMock";

export default async function MeusPedidos() {
  const perfil = await requireCliente();

  if (isSupabaseConfigured) {
    const pedidos = await getPedidosDoCliente(perfil.id);
    return <MeusPedidosView pedidos={pedidos} />;
  }

  return <MeusPedidosMock clienteId={perfil.id} />;
}
