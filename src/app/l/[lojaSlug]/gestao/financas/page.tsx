import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getTransacoesAdmin } from "@/lib/data/financas-admin";
import { FinancasView } from "./FinancasView";

export default async function GestaoFinancas({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const transacoes = await getTransacoesAdmin(loja.id, 2000);

  return <FinancasView nomeLoja={loja.nome} transacoes={transacoes} />;
}
