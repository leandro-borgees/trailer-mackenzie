import { Manrope } from "next/font/google";
import { LandingPage } from "@/components/marketing/LandingPage";
import { faq } from "@/lib/marketing/planos";

// vitrine sem planos nem preços: a pergunta sobre comissão fica fora até eles serem definidos
const perguntas = faq.filter(([pergunta]) => !pergunta.includes("comissão"));

const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"] });

export default function MesaViva() {
  return (
    <div className={manrope.variable}>
      <LandingPage perguntas={perguntas} />
    </div>
  );
}
