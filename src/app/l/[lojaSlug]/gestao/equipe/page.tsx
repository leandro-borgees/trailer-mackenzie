import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { papelDaLoja } from "@/lib/data/perfil";
import { EquipeView } from "./EquipeView";

export default async function GestaoEquipe({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  const meuPapel = await papelDaLoja(loja.id);
  return <EquipeView lojaId={loja.id} lojaSlug={loja.slug} nomeLoja={loja.nome} meuPapel={meuPapel} />;
}
