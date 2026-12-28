import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader } from "@/components/admin/mesaviva/shared";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { requireAdminDaLoja } from "@/lib/data/perfil";
import { ListaAvisos } from "./ListaAvisos";

export default async function GestaoAvisos({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  await requireAdminDaLoja(lojaSlug, loja.id);

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader title="Avisos" />
        <ListaAvisos lojaSlug={lojaSlug} />
      </div>
    </AppShell>
  );
}
