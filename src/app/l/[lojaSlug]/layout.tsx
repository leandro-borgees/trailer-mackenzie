import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { LojaProvider } from "@/lib/loja/loja-context";
import { CarrinhoProvider } from "@/lib/cart/cart-context";
import { derivarTema, temaCssVars } from "@/lib/loja/cores";

// nome da loja na aba do navegador e no atalho do iPhone
export async function generateMetadata({ params }: { params: Promise<{ lojaSlug: string }> }): Promise<Metadata> {
  const loja = await getLojaPorSlug((await params).lojaSlug);
  if (!loja) return {};
  return { title: loja.nome, manifest: `/l/${loja.slug}/manifest.webmanifest`, appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: loja.nome } };
}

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

  // display:contents não gera caixa própria (zero impacto de layout) — só
  // carrega as variáveis CSS de cor pra toda a árvore abaixo herdar.
  const estiloTema: CSSProperties = { display: "contents", ...temaCssVars(derivarTema(loja.cor_primaria)) };

  return (
    <div style={estiloTema}>
      <LojaProvider loja={loja}>
        <CarrinhoProvider lojaId={loja.id}>{children}</CarrinhoProvider>
      </LojaProvider>
    </div>
  );
}
