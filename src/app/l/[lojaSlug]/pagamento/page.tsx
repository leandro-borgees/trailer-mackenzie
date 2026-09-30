import { notFound } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getConfiguracaoPagamentoPublica } from "@/lib/pagamento/configuracao";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { lerConfigEntrega } from "@/lib/entrega/cotar";
import { PagamentoClient } from "./PagamentoClient";

export default async function Pagamento({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const config = isSupabaseConfigured
    ? await getConfiguracaoPagamentoPublica(loja.id)
    : { gatewayAtivo: "pagbank" as const, mercadoPagoPublicKey: null };

  // entrega só aparece se a loja ligou, é entrega própria e já tem localização (CEP geocodificado)
  const cfgEntrega = isSupabaseConfigured ? await lerConfigEntrega(loja.id) : null;
  const entrega =
    cfgEntrega && cfgEntrega.entrega_ativa && cfgEntrega.entrega_modo === "propria" && cfgEntrega.loja_lat != null
      ? { pedidoMinimo: cfgEntrega.pedido_minimo_entrega, acrescimoMin: cfgEntrega.entrega_acrescimo_min }
      : null;

  return (
    <PagamentoClient
      lojaId={loja.id}
      lojaSlug={loja.slug}
      gatewayAtivo={config.gatewayAtivo}
      mercadoPagoPublicKey={config.mercadoPagoPublicKey}
      entrega={entrega}
    />
  );
}
