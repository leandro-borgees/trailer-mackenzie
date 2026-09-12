import { requireAdmin } from "@/lib/data/perfil";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getProdutos } from "@/lib/data/produtos";
import { AdminCardapioSupabase } from "./AdminCardapioSupabase";
import { AdminCardapioMock } from "./AdminCardapioMock";

export default async function AdminCardapio() {
  await requireAdmin();

  if (isSupabaseConfigured) {
    const produtos = await getProdutos();
    return <AdminCardapioSupabase produtosIniciais={produtos} />;
  }

  return <AdminCardapioMock />;
}
