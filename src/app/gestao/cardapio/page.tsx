import { requireAdmin } from "@/lib/data/perfil";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getProdutos } from "@/lib/data/produtos";
import { AdminCardapioSupabase } from "./AdminCardapioSupabase";
import { AdminCardapioMock } from "./AdminCardapioMock";

export default async function AdminCardapio() {
  if (isSupabaseConfigured) {
    const [, produtos] = await Promise.all([requireAdmin(), getProdutos()]);
    return <AdminCardapioSupabase produtosIniciais={produtos} />;
  }

  await requireAdmin();
  return <AdminCardapioMock />;
}
