import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getDashboardStats } from "@/lib/data/dashboard";
import { getChaveAberto, getLojaAberta } from "@/lib/data/loja-config";
import { AdminDashboardSupabase } from "./AdminDashboardSupabase";
import { AdminDashboardMock } from "./AdminDashboardMock";

export default async function AdminDashboard({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  if (isSupabaseConfigured) {
    const [stats, chaveAberto, abertaAgora] = await Promise.all([
      getDashboardStats(loja.id),
      getChaveAberto(loja.id),
      getLojaAberta(loja.id),
    ]);
    return (
      <AdminDashboardSupabase
        lojaId={loja.id}
        nomeLoja={loja.nome}
        abertoInicial={chaveAberto}
        foraDoHorario={chaveAberto && !abertaAgora}
        stats={stats}
      />
    );
  }

  return <AdminDashboardMock nomeLoja={loja.nome} />;
}
