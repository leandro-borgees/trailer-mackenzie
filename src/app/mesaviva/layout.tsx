import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "MesaViva — todos os seus pedidos numa fila só",
  description: "Cardápio próprio, iFood e balcão no mesmo painel, com Pix e cartão direto na sua conta.",
  // sem indexação até os planos e preços reais estarem definidos.
  robots: { index: false, follow: false },
};

// Cada página do site (home, entrar, assinar…) aplica o próprio `.admin-theme`
// (mesma identidade H3 Clara do painel da loja) e o próprio layout de tela cheia.
export const viewport: Viewport = { themeColor: "#0c2131" };

export default function MesaVivaLayout({ children }: { children: ReactNode }) {
  return children;
}
