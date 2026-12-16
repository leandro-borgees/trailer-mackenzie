import Link from "next/link";
import { notFound } from "next/navigation";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getConfiguracaoPagamentoPublica, lojaRecebePagamento } from "@/lib/pagamento/configuracao";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { lerConfigEntrega } from "@/lib/entrega/cotar";
import { PagamentoClient } from "./PagamentoClient";

export default async function Pagamento({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  if (isSupabaseConfigured && !(await lojaRecebePagamento(loja.id))) {
    return (
      <PhoneShell>
        <div className="flex min-h-dvh flex-col items-center justify-center px-7 text-center">
          <h1 className="font-display text-2xl font-bold text-dark">Pedidos pelo site em breve</h1>
          <p className="mt-2 text-[0.9rem] text-ink-soft">
            {loja.nome} ainda não está recebendo pagamentos pelo site. Nada foi cobrado.
          </p>
          <Link href={`/l/${loja.slug}/cardapio`} className="mt-6 rounded-full bg-orange px-6 py-3 text-sm font-extrabold text-white">
            Voltar ao cardápio
          </Link>
        </div>
      </PhoneShell>
    );
  }

  const config = isSupabaseConfigured
    ?await getConfiguracaoPagamentoPublica(loja.id)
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
