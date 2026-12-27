import { Poppins } from "next/font/google";
import { LandingPage } from "@/components/marketing/LandingPage";
import { faq } from "@/lib/marketing/planos";

// vitrine sem planos nem preços: a pergunta sobre comissão fica fora até eles serem definidos
const perguntas = faq.filter(([pergunta]) => !pergunta.includes("comissão"));

// a imagem que aparece quando alguém compartilha o link
export const metadata = { openGraph: { images: [{ url: "https://teifood.com.br/vitrine/compartilhar.jpg", width: 1200, height: 630 }] } };

// a letra mais parecida com a do logo
const poppins = Poppins({ variable: "--font-marca", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });

export default function TeiFood() {
  return (
    <div className={poppins.variable}>
      <LandingPage perguntas={perguntas} />
    </div>
  );
}
