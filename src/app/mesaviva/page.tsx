import { LandingPage } from "@/components/marketing/LandingPage";
import { faq } from "@/lib/marketing/planos";

// vitrine sem planos nem preços: a pergunta sobre comissão fica fora até eles serem definidos
const perguntas = faq.filter(([pergunta]) => !pergunta.includes("comissão"));

export default function MesaViva() {
  return <LandingPage perguntas={perguntas} />;
}
