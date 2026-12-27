import { Poppins } from "next/font/google";
import { LandingPage } from "@/components/marketing/LandingPage";
import { faq } from "@/lib/marketing/planos";

// vitrine sem planos nem preços: a pergunta sobre comissão fica fora até eles serem definidos
// só as dúvidas que a página ainda não respondeu nas seções
const naPagina = ["Quanto custa?", "Como eu começo?", "Os canais já vêm ligados?", "Onde cai o dinheiro do Pix e do cartão?", "Que aparelho eu preciso?", "Funciona com impressora?"];
const perguntas = faq.filter(([pergunta]) => naPagina.includes(pergunta));

// a imagem que aparece quando alguém compartilha o link
const capa = { url: "https://teifood.com.br/vitrine/compartilhar-v2.jpg", width: 1200, height: 630, alt: "TeiFood: do primeiro pedido ao fechamento do caixa" };
export const metadata = { openGraph: { type: "website", locale: "pt_BR", siteName: "TeiFood", url: "https://teifood.com.br/", images: [capa] }, twitter: { card: "summary_large_image", images: [capa] } };

// a letra mais parecida com a do logo
const poppins = Poppins({ variable: "--font-marca", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });

export default function TeiFood() {
  return (
    <div className={poppins.variable}>
      <LandingPage perguntas={perguntas} />
    </div>
  );
}
