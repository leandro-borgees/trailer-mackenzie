import { LandingPage } from "@/components/marketing/LandingPage";
import { faqComTaxa } from "@/lib/marketing/planos";
import { comissaoConfiguradaCentavos } from "@/lib/pagamento/comissao";

export default function MesaViva() {
  return <LandingPage perguntas={faqComTaxa(comissaoConfiguradaCentavos())} />;
}
