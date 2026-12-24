import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getConfigEntregaAdmin, getLojaDados, getTempoPreparoMinutos } from "@/lib/data/loja-config";
import { LojaBrandingView } from "./LojaBrandingView";
import { getMidiaLoja } from "@/lib/loja/midia";

export default async function GestaoLoja({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [tempoPreparoMinutos, dados, entrega, midia] = await Promise.all([
    getTempoPreparoMinutos(loja.id),
    getLojaDados(loja.id),
    getConfigEntregaAdmin(loja.id),
    getMidiaLoja(loja.id),
  ]);

  return (
    <LojaBrandingView
      lojaId={loja.id}
      nomeLoja={loja.nome}
      corPrimariaInicial={loja.cor_primaria}
      tempoPreparoMinutosInicial={tempoPreparoMinutos}
      dadosIniciais={dados}
      entregaInicial={entrega}
      midiaInicial={midia}
    />
  );
}
