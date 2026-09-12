import { requireAdmin } from "@/lib/data/perfil";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getPedidosAdmin } from "@/lib/data/pedidos";
import { AdminPedidosSupabase } from "./AdminPedidosSupabase";
import { AdminPedidosMock } from "./AdminPedidosMock";

export default async function AdminPedidos() {
  if (isSupabaseConfigured) {
    const [, pedidos] = await Promise.all([requireAdmin(), getPedidosAdmin()]);
    return <AdminPedidosSupabase pedidosIniciais={pedidos} />;
  }

  await requireAdmin();
  return <AdminPedidosMock />;
}
