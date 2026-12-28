import { modoDemo, ID_VAZIO } from "@/lib/mock/demo/modo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LojaShell } from "@/components/ui/LojaShell";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getConfiguracaoPagamentoPublica, lojaRecebePagamento } from "@/lib/pagamento/configuracao";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { lerConfigEntrega } from "@/lib/entrega/cotar";
import { getLojaAberta, getLojaDados, getTempoPreparoMinutos } from "@/lib/data/loja-config";
import { getAgenda } from "@/lib/agendamento/dados";
import { viewportCliente } from "@/components/cliente/viewport";
import { botaoPrincipal } from "@/components/cliente/botoes";
import { PagamentoClient } from "./PagamentoClient";
import { FORMAS_NA_ENTREGA, SEM_NA_ENTREGA } from "@/lib/pagamento/na-entrega";
import { lerNaEntrega } from "@/lib/pagamento/na-entrega-config";

export const viewport = viewportCliente;

export default async function Pagamento({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const online = !isSupabaseConfigured || (await lojaRecebePagamento(loja.id));
  const naEntrega = modoDemo
    ? { ...SEM_NA_ENTREGA, formas: FORMAS_NA_ENTREGA.map((f) => f.id) }
    : isSupabaseConfigured
      ? await lerNaEntrega(loja.id)
      : SEM_NA_ENTREGA;

  if (!online && naEntrega.formas.length === 0) {
    return (
      <LojaShell>
        <div className="flex min-h-dvh flex-col items-center justify-center px-7 text-center">
          <h1 className="font-display text-2xl font-bold text-dark">Pedidos pelo TeiFood em breve</h1>
          <p className="mt-2 text-[0.9rem] text-ink-soft">
            {loja.nome} ainda não está recebendo pagamentos pelo TeiFood. Nada foi cobrado.
          </p>
          <Link href={`/l/${loja.slug}/cardapio`} className={`${botaoPrincipal} mt-6`}>
            Voltar ao cardápio
          </Link>
        </div>
      </LojaShell>
    );
  }

  const config = isSupabaseConfigured
    ? await getConfiguracaoPagamentoPublica(loja.id)
    : { mercadoPagoPublicKey: null };

  // entrega só aparece se a loja ligou, é entrega própria e já tem localização (CEP geocodificado)
  const cfgEntrega = isSupabaseConfigured ? await lerConfigEntrega(loja.id) : null;
  const entrega =
    cfgEntrega && cfgEntrega.entrega_ativa && cfgEntrega.entrega_modo === "propria" && cfgEntrega.loja_lat != null
      ? { pedidoMinimo: cfgEntrega.pedido_minimo_entrega, acrescimoMin: cfgEntrega.entrega_acrescimo_min }
      : modoDemo && loja.id !== ID_VAZIO
        ? { pedidoMinimo: 20, acrescimoMin: 20 }
        : null;

  const [aberta, dados, tempoPreparo] = isSupabaseConfigured || modoDemo
    ? await Promise.all([getLojaAberta(loja.id), getLojaDados(loja.id), getTempoPreparoMinutos(loja.id)])
    : [true, null, 20];
  const e = dados?.endereco;
  const retirada = e?.logradouro ? [[e.logradouro, e.numero].filter(Boolean).join(", "), e.bairro, e.cidade].filter(Boolean).join(" · ") : null;

  const agenda = await getAgenda(loja.id);

  return (
    <PagamentoClient
      agenda={agenda}
      aberta={aberta}
      enderecoRetirada={retirada}
      tempoPreparo={tempoPreparo}
      lojaId={loja.id}
      lojaSlug={loja.slug}
      mercadoPagoPublicKey={config.mercadoPagoPublicKey}
      entrega={entrega}
      online={online}
      naEntrega={naEntrega}
    />
  );
}
