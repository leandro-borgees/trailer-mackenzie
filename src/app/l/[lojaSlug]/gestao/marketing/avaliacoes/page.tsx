import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader } from "@/components/admin/mesaviva/shared";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getAvaliacoesAdmin } from "@/lib/avaliacoes/dados";
import { Avaliacoes } from "./Avaliacoes";

export default async function PaginaAvaliacoes({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  const avaliacoes = await getAvaliacoesAdmin(loja.id);

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader title="Avaliações" description="O que os clientes acharam dos pedidos. A nota e o primeiro nome aparecem no seu cardápio." />
        <Avaliacoes iniciais={avaliacoes} />
      </div>
    </AppShell>
  );
}
