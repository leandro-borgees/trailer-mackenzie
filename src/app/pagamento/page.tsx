import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getConfiguracaoPagamentoPublica } from "@/lib/pagamento/configuracao";
import { PagamentoClient } from "./PagamentoClient";

export default async function Pagamento() {
  const config = isSupabaseConfigured
    ? await getConfiguracaoPagamentoPublica()
    : { gatewayAtivo: "pagbank" as const, mercadoPagoPublicKey: null };

  return <PagamentoClient gatewayAtivo={config.gatewayAtivo} mercadoPagoPublicKey={config.mercadoPagoPublicKey} />;
}
