import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getDashboardStats } from "@/lib/data/dashboard";
import { getLojaAberta } from "@/lib/data/loja-config";
import { AdminDashboardSupabase } from "./AdminDashboardSupabase";
import { AdminDashboardMock } from "./AdminDashboardMock";

export default async function AdminDashboard({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  if (isSupabaseConfigured) {
    const [stats, abertoInicial] = await Promise.all([getDashboardStats(loja.id), getLojaAberta(loja.id)]);
    return <AdminDashboardSupabase lojaId={loja.id} nomeLoja={loja.nome} abertoInicial={abertoInicial} stats={stats} />;
  }

  return <AdminDashboardMock nomeLoja={loja.nome} />;
}
