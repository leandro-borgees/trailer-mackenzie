import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getTransacoesAdmin } from "@/lib/data/financas-admin";
import { getIntegracoesDaLoja } from "@/lib/data/integracoes";
import { FinancasView } from "./FinancasView";

export default async function GestaoFinancas({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [transacoes, integracoes] = await Promise.all([getTransacoesAdmin(loja.id, 2000), getIntegracoesDaLoja(loja.id)]);
  const temIfood = integracoes.some((i) => i.provedor === "ifood" && i.status === "conectada");

  return <FinancasView nomeLoja={loja.nome} transacoes={transacoes} temIfood={temIfood} />;
}
