import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { LojaBrandingView } from "./LojaBrandingView";

export default async function GestaoLoja({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  return <LojaBrandingView lojaId={loja.id} nomeLoja={loja.nome} corPrimariaInicial={loja.cor_primaria} />;
}
