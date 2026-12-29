import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { bloquearAtendente } from "@/lib/data/perfil";

// Relatórios também é financeiro pra esse efeito (relatório TeiFood x BigDim, item 13).
export default async function RelatoriosLayout({ children, params }: { children: ReactNode; params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  await bloquearAtendente(lojaSlug, loja.id);
  return children;
}
