import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { ImpressaoView } from "./ImpressaoView";

export default async function GestaoImpressao({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  return <ImpressaoView nomeLoja={loja.nome} />;
}
