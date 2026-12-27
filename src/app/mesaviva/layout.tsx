import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "TeiFood — venda mais e controle tudo numa tela só",
  description: "Pedidos do iFood, do seu cardápio e do balcão numa tela só, com pagamento, entrega, fidelidade e caixa.",
  // sem indexação até o dono liberar a divulgação.
  robots: { index: false, follow: false },
};

// Cada página do site (home, entrar, assinar…) aplica o próprio `.admin-theme`
// (mesma identidade H3 Clara do painel da loja) e o próprio layout de tela cheia.
export const viewport: Viewport = { themeColor: "#ffffff" };

export default function MesaVivaLayout({ children }: { children: ReactNode }) {
  return children;
}
