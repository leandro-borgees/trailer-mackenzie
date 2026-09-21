import { notFound } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getConfiguracaoPagamentoPublica } from "@/lib/pagamento/configuracao";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { PagamentoClient } from "./PagamentoClient";

export default async function Pagamento({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const config = isSupabaseConfigured
    ? await getConfiguracaoPagamentoPublica(loja.id)
    : { gatewayAtivo: "pagbank" as const, mercadoPagoPublicKey: null };

  return <PagamentoClient lojaId={loja.id} gatewayAtivo={config.gatewayAtivo} mercadoPagoPublicKey={config.mercadoPagoPublicKey} />;
}
