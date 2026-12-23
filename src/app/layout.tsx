import type { Metadata, Viewport } from "next";
import { DM_Serif_Display, Nunito, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";

// Serif editorial pros títulos de seção (substituiu o Baloo 2 nesse papel —
// ver globals.css: --font-display agora aponta pra essa fonte, então todo
// h1/h2 do site vira serif de uma vez, sem precisar trocar classe por classe).
const dmSerifDisplay = DM_Serif_Display({
  variable: "--font-dm-serif",
  subsets: ["latin"],
  weight: "400",
  preload: false,
});

const nunito = Nunito({
  variable: "--font-nunito",
  subsets: ["latin"],
  weight: ["400", "600", "700", "800"],
  preload: false,
});

// Fonte do painel, do site e das telas do cliente (ver tokens.css). Sem preload de propósito: com
// preload o navegador segura a primeira pintura esperando a fonte (medido em 23/12/2026: +0,2 s).
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  preload: false,
});

export const metadata: Metadata = {
  title: "MesaViva",
  description: "Cardápio e pedidos online.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "MesaViva",
  },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${dmSerifDisplay.variable} ${nunito.variable} ${jakarta.variable}`}>
      <body className="min-h-dvh bg-bg font-body text-dark antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
