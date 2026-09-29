import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getSaques, getDisponivelParaSaque } from "@/lib/data/saques";
import { FinanceiroView } from "./FinanceiroView";

export default async function GestaoFinanceiro({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [saques, disponivel] = await Promise.all([getSaques(loja.id), getDisponivelParaSaque(loja.id)]);

  return <FinanceiroView lojaId={loja.id} nomeLoja={loja.nome} disponivelInicial={disponivel} saquesIniciais={saques} />;
}
