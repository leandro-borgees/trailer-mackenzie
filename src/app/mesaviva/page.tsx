import { Poppins } from "next/font/google";
import { LandingPage } from "@/components/marketing/LandingPage";
import { faq } from "@/lib/marketing/planos";

// vitrine sem planos nem preços: a pergunta sobre comissão fica fora até eles serem definidos
const perguntas = faq.filter(([pergunta]) => !pergunta.includes("comissão"));

// a letra mais parecida com a do logo
const poppins = Poppins({ variable: "--font-marca", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });

export default function MesaViva() {
  return (
    <div className={poppins.variable}>
      <LandingPage perguntas={perguntas} />
    </div>
  );
}
