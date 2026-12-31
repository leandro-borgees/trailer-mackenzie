import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getConfigEntregaAdmin } from "@/lib/data/loja-config";
import { TempoEntregaView } from "./TempoEntregaView";

export default async function GestaoTempoEntrega({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const entrega = await getConfigEntregaAdmin(loja.id);

  return <TempoEntregaView lojaId={loja.id} lojaSlug={loja.slug} nomeLoja={loja.nome} acrescimoInicial={entrega.acrescimoMin} />;
}
