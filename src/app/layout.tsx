import { Abertura } from "@/components/app/Abertura";
import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Poppins } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { CapturaInstalacao } from "@/components/app/CapturaInstalacao";

// Letra do logo: títulos, marca e botões.
const poppins = Poppins({
  variable: "--font-marca",
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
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
  title: "TeiFood",
  description: "Cardápio e pedidos online.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "TeiFood",
  },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html suppressHydrationWarning lang="pt-BR" className={`${poppins.variable} ${jakarta.variable}`}>
      <body className="min-h-dvh bg-bg font-body text-dark antialiased">
        <Abertura />
        <Providers>{children}</Providers>
        <CapturaInstalacao />
      </body>
    </html>
  );
}
