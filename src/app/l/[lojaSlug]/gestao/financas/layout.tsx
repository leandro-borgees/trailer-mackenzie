import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { bloquearFinanceiro } from "@/lib/data/perfil";

// Financeiro é fora do alcance do atendente (relatório TeiFood x BigDim, item 13).
// Esconder o menu não basta: isso trava a rota em qualquer navegação, inclusive client-side.
export default async function FinancasLayout({ children, params }: { children: ReactNode; params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  await bloquearFinanceiro(lojaSlug, loja.id);
  return children;
}
