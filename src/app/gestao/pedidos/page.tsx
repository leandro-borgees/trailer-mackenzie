import { requireAdmin } from "@/lib/data/perfil";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getPedidosAdmin } from "@/lib/data/pedidos";
import { AdminPedidosSupabase } from "./AdminPedidosSupabase";
import { AdminPedidosMock } from "./AdminPedidosMock";

export default async function AdminPedidos() {
  await requireAdmin();

  if (isSupabaseConfigured) {
    const pedidos = await getPedidosAdmin();
    return <AdminPedidosSupabase pedidosIniciais={pedidos} />;
  }

  return <AdminPedidosMock />;
}
