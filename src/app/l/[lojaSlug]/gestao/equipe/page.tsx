import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { bloquearPapel, papelDaLoja } from "@/lib/data/perfil";
import { EquipeView } from "./EquipeView";

// Equipe não é do operador (gestor de pedidos simplificado: fora do próprio menu dele) — além de não
// gerenciar ninguém, listaria o nome/e-mail de todo mundo que administra a loja. Gerente/atendente já
// viam só a lista, sem mexer em ninguém (EquipeView, souDono); isso continua como era.
export default async function GestaoEquipe({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  await bloquearPapel(lojaSlug, loja.id, ["operador"]);
  const meuPapel = await papelDaLoja(loja.id);
  return <EquipeView lojaId={loja.id} lojaSlug={loja.slug} nomeLoja={loja.nome} meuPapel={meuPapel} />;
}
