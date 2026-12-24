import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PainelDesempenho, type BuscaDesempenho } from "@/components/admin/visoes/PainelDesempenho";
import { getLojaPorSlug } from "@/lib/data/lojas";

/** Desempenho por período, canal, conta e datas. */
export default async function Desempenho({ params, searchParams }: { params: Promise<{ lojaSlug: string }>; searchParams: Promise<BuscaDesempenho> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <PainelDesempenho lojaId={loja.id} q={await searchParams} />
    </AppShell>
  );
}
