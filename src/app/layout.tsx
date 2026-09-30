import type { Metadata, Viewport } from "next";
import { DM_Serif_Display, Nunito, Alfa_Slab_One, Manrope } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";

// Serif editorial pros títulos de seção (substituiu o Baloo 2 nesse papel —
// ver globals.css: --font-display agora aponta pra essa fonte, então todo
// h1/h2 do site vira serif de uma vez, sem precisar trocar classe por classe).
const dmSerifDisplay = DM_Serif_Display({
  variable: "--font-dm-serif",
  subsets: ["latin"],
  weight: "400",
});

const nunito = Nunito({
  variable: "--font-nunito",
  subsets: ["latin"],
  weight: ["400", "600", "700", "800"],
});

// Fonte rústica só pra logo do Trailer do Erivan (capa/login) — não é a
// fonte de UI do resto do app.
const alfaSlabOne = Alfa_Slab_One({
  variable: "--font-rustic-src",
  subsets: ["latin"],
  weight: "400",
});

// Fonte do painel de gestão (admin), separada da fonte lúdica do site do
// cliente (Nunito) — dashboard pede uma sans mais neutra/"premium". Só é
// usada dentro de .admin-theme (ver globals.css), nunca nas telas do cliente.
const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "Trailer do Erivan — Vila Mackenzie",
  description: "Peça no food truck da Vila Mackenzie e retire no local.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Trailer do Erivan",
  },
};

export const viewport: Viewport = {
  themeColor: "#ff7a00",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${dmSerifDisplay.variable} ${nunito.variable} ${alfaSlabOne.variable} ${manrope.variable}`}>
      <body className="min-h-dvh bg-bg font-body text-dark antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
