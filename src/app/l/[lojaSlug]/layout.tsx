import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ViewTransition, type CSSProperties, type ReactNode } from "react";
import { MenuCliente } from "@/components/app/MenuCliente";
import { OrigemAnuncio } from "@/components/cliente/OrigemAnuncio";
import { PixelMeta } from "@/components/cliente/PixelMeta";
import { getPixelMeta } from "@/lib/data/pixel";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { LojaProvider } from "@/lib/loja/loja-context";
import { CarrinhoProvider } from "@/lib/cart/cart-context";
import { derivarTema, temaCssVars } from "@/lib/loja/cores";

// nome da loja na aba do navegador e no atalho do iPhone
export async function generateMetadata({ params }: { params: Promise<{ lojaSlug: string }> }): Promise<Metadata> {
  const loja = await getLojaPorSlug((await params).lojaSlug);
  if (!loja) return {};
  return { title: loja.nome, manifest: `/l/${loja.slug}/manifest.webmanifest`, appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "TeiFood" } };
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

  // sem cor própria (ou ainda no navy padrão da identidade antiga), a loja usa o café da plataforma
  const corDaLoja = !loja.cor_primaria || loja.cor_primaria.toLowerCase() === "#14213d" ? "#4a2c1d" : loja.cor_primaria;

  const pixel = await getPixelMeta(loja.id);

  // display:contents não gera caixa própria (zero impacto de layout) — só
  // carrega as variáveis CSS de cor pra toda a árvore abaixo herdar.
  const estiloTema: CSSProperties = { display: "contents", ...temaCssVars(derivarTema(corDaLoja)) };

  return (
    <div style={estiloTema}>
      <PixelMeta id={pixel} />
      <OrigemAnuncio lojaId={loja.id} />
      <LojaProvider loja={loja}>
        <CarrinhoProvider lojaId={loja.id}>
          <ViewTransition default="none" update={{ "mv-frente": "mv-frente", "mv-tras": "mv-tras", default: "none" }}>
            <div>{children}</div>
          </ViewTransition>
          <MenuCliente />
        </CarrinhoProvider>
      </LojaProvider>
    </div>
  );
}
