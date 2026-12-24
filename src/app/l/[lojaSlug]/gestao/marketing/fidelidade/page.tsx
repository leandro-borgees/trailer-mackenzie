import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader } from "@/components/admin/mesaviva/shared";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getFidelidade } from "@/lib/fidelidade/dados";
import { Fidelidade } from "./Fidelidade";
import { CuponsCodigo } from "./CuponsCodigo";
import { getCupomCodigos } from "@/lib/fidelidade/codigos";

export default async function PaginaFidelidade({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  const [dados, codigos] = await Promise.all([getFidelidade(loja.id), getCupomCodigos(loja.id)]);

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader title="Fidelidade" />
        <Fidelidade lojaId={loja.id} dados={dados} />
        <CuponsCodigo lojaId={loja.id} iniciais={codigos} />
      </div>
    </AppShell>
  );
}
