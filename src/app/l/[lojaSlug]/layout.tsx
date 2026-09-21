import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { LojaProvider } from "@/lib/loja/loja-context";
import { CarrinhoProvider } from "@/lib/cart/cart-context";

export default async function LojaLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ lojaSlug: string }>;
}) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja || !loja.ativa) notFound();

  return (
    <LojaProvider loja={loja}>
      <CarrinhoProvider lojaId={loja.id}>{children}</CarrinhoProvider>
    </LojaProvider>
  );
}
