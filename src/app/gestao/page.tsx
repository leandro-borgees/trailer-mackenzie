import { requireAdmin } from "@/lib/data/perfil";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getDashboardStats } from "@/lib/data/dashboard";
import { getLojaAberta } from "@/lib/data/loja-config";
import { AdminDashboardSupabase } from "./AdminDashboardSupabase";
import { AdminDashboardMock } from "./AdminDashboardMock";

export default async function AdminDashboard() {
  if (isSupabaseConfigured) {
    const [, stats, abertoInicial] = await Promise.all([
      requireAdmin(),
      getDashboardStats(),
      getLojaAberta(),
    ]);
    return <AdminDashboardSupabase abertoInicial={abertoInicial} stats={stats} />;
  }

  await requireAdmin();
  return <AdminDashboardMock />;
}
