import type { CSSProperties, ReactNode } from "react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "MesaViva — cardápio digital e pedidos para o seu restaurante",
  description: "Cardápio digital, pedidos com Pix e cartão e retirada presencial. Sem comissão por pedido.",
  // sem indexação até os planos e preços reais estarem definidos.
  robots: { index: false, follow: false },
};

// Vermelho profundo da marca MesaViva no lugar do laranja do app do cliente —
// mesma técnica das lojas (sobrescrever a variável CSS num elemento pai).
const tema: CSSProperties = {
  ["--color-orange" as string]: "#7c1c1c",
  ["--color-orange-deep" as string]: "#5e1414",
  ["--color-bg" as string]: "#faf8f6",
};

export default function MesaVivaLayout({ children }: { children: ReactNode }) {
  return (
    <div style={tema} className="min-h-dvh bg-bg text-dark">
      {children}
    </div>
  );
}
