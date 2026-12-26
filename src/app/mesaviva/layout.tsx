import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "TeiFood — sua operação inteira num lugar só",
  description: "Cardápio próprio, iFood, balcão, caixa, estoque e entregas no mesmo painel, com assistente de IA.",
  // sem indexação até o dono liberar a divulgação.
  robots: { index: false, follow: false },
};

// Cada página do site (home, entrar, assinar…) aplica o próprio `.admin-theme`
// (mesma identidade H3 Clara do painel da loja) e o próprio layout de tela cheia.
export const viewport: Viewport = { themeColor: "#ffffff" };

export default function MesaVivaLayout({ children }: { children: ReactNode }) {
  return children;
}
