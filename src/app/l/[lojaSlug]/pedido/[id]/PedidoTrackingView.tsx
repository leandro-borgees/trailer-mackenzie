"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LojaShell } from "@/components/ui/LojaShell";
import { Topo } from "@/components/cliente/Topo";
import { botaoPrincipal, botaoSecundario, cartao } from "@/components/cliente/botoes";
import { useCarrinhoPago } from "@/components/cliente/useCarrinhoPago";
import { FeitoComMesaViva } from "@/components/cliente/Marca";
import { COR_SITUACAO, situacaoDoPedido } from "@/components/cliente/situacao";
import { Timeline, formatarJanelaHorario } from "@/components/ui/Timeline";
import { formatMoney, formatNomeItemPedido } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { createClient } from "@/lib/supabase/client";
import { useLoja } from "@/lib/loja/loja-context";
import { cn } from "@/lib/cn";
import type { PedidoComItens, StatusPedido } from "@/lib/types";
import { ehEntregaPropria, formatarEndereco, type EntregaStatus } from "@/lib/entrega/pedido";
import { AvisoDoPedido, RastreioEntrega } from "./RastreioEntrega";
import { entregaIfoodAtiva, rotuloEntregaIfood } from "@/lib/ifood/shipping-tipos";

const mensagens: Record<string, string> = {
  aguardando_pagamento: "Confirmando seu pagamento...",
  recebido: "Recebemos seu pedido!",
  em_preparo: "Seu pedido está sendo preparado com carinho.",
  finalizado: "Seu pedido está pronto! Pode vir buscar.",
  retirado: "Pedido retirado. Obrigado!",
  cancelado: "Esse pedido foi cancelado.",
};

export interface DadosRetirada {
  endereco: string | null;
  telefone: string | null;
}

export function PedidoTrackingView({
  pedido: pedidoInicial,
  nomeLoja,
  retirada,
}: {
  pedido: PedidoComItens;
  nomeLoja: string;
  retirada?: DadosRetirada;
}) {
  const searchParams = useSearchParams();
  const { href } = useLoja();
  const [pedido, setPedido] = useState(pedidoInicial);
  const recemFeito = searchParams.get("novo") === "1";
  useCarrinhoPago(pedido as typeof pedido & { estoque_pendente_em?: string | null });
  const cancelado = pedido.status === "cancelado";
  // pagamento aprovado quando o produto já tinha esgotado: a loja decide se atende ou estorna
  const semEstoque = pedido.status === "aguardando_pagamento" && !!(pedido as { estoque_pendente_em?: string | null }).estoque_pendente_em;

  const estorno = pedido as { estorno_pendente_em?: string | null; estorno_feito_em?: string | null };
  const textoEstorno = !cancelado || !estorno.estorno_pendente_em
    ? null
    : estorno.estorno_feito_em
      ? "A loja informou que já devolveu o valor pago. O prazo para aparecer depende do seu banco ou cartão."
      : "Seu pagamento foi recebido e a loja ainda precisa devolver o valor. Você não precisa pagar de novo.";

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let desmontado = false;
    const supabase = createClient();
    let canal: ReturnType<typeof supabase.channel> | undefined;

    // espera a sessão resolver antes de assinar — senão o "join" do canal sai
    // sem token de acesso e o RLS trata a conexão como anônima, sem erro
    // nenhum (só não recebe evento algum). Ver src/lib/supabase/client.ts.
    supabase.auth.getSession().then(() => {
      if (desmontado) return;
      canal = supabase
        .channel(`pedido-detalhe-${crypto.randomUUID()}`)
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "pedidos", filter: `id=eq.${pedidoInicial.id}` },
          (payload) => {
            const novoStatus = payload.new.status as StatusPedido;
            const prontoEstimadoEm = payload.new.pronto_estimado_em as string | null;
            const novaEntrega = (payload.new.entrega_status ?? null) as EntregaStatus | null;
            const pendente = (payload.new.estoque_pendente_em ?? null) as string | null;
            const estornoNovo = { estorno_pendente_em: (payload.new.estorno_pendente_em ?? null) as string | null, estorno_feito_em: (payload.new.estorno_feito_em ?? null) as string | null };
            setPedido((atual) => ({ ...atual, ...estornoNovo, entrega_dados: (payload.new.entrega_dados ?? atual.entrega_dados ?? null) as typeof atual.entrega_dados, status: novoStatus, pronto_estimado_em: prontoEstimadoEm, entrega_status: novaEntrega, estoque_pendente_em: pendente }));
          },
        )
        .subscribe((status, err) => {
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") console.error("realtime pedido:", status, err);
        });
    });

    return () => {
      desmontado = true;
      if (canal) supabase.removeChannel(canal);
    };
  }, [pedidoInicial.id]);

  const entrega = ehEntregaPropria(pedido);
  const aCaminho = entrega && pedido.entrega_status === "a_caminho";
  const pronto = pedido.status === "finalizado";
  const { rotulo, situacao } = situacaoDoPedido({ status: pedido.status, entrega, entregaStatus: pedido.entrega_status, semEstoque });
  const cor = COR_SITUACAO[situacao];
  const taxaEntrega = entrega ? Number(pedido.taxa_entrega ?? 0) : 0;
  const previsao = pedido.status === "em_preparo" && pedido.pronto_estimado_em;
  const numero = pedido.id.slice(0, 8);
  const whatsapp = retirada?.telefone?.replace(/\D/g, "");
  const frase = pronto
    ? entrega
      ? aCaminho
        ? "Seu pedido saiu para entrega!"
        : "Seu pedido está pronto e já vai sair."
      : "Pode vir buscar! Mostre o número do pedido no balcão."
    : entrega && pedido.status === "retirado"
      ? "Pedido entregue. Bom apetite!"
      : semEstoque
        ? "Recebemos seu pagamento, mas um item acabou de esgotar."
        : mensagens[pedido.status];

  return (
    <LojaShell>
      <div className="mx-auto max-w-[640px] pb-10 lg:max-w-[1040px]">
        <Topo titulo={nomeLoja} voltar={href("/pedido")} />

        {recemFeito && (pedido.status === "recebido" || pedido.status === "em_preparo") && (
          <p role="status" className="mx-4 mb-3 rounded-mv bg-sit-pronto-suave px-4 py-3 text-[0.9rem] font-bold text-sit-pronto lg:mx-6">
            ✓ Pedido confirmado! Total de {formatMoney(pedido.valor_total)}.
          </p>
        )}

        <div className="flex flex-col gap-3 px-4 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-5 lg:px-6">
          <div className="flex min-w-0 flex-col gap-3">
            <section className={cn(cartao, "p-4")}>
              <p className="text-[0.85rem] font-bold text-ink-soft">
                Pedido <span className={cn("font-extrabold", cor.texto)}>#{numero}</span>
              </p>
              <p aria-live="polite" className={cn("mt-0.5 font-display text-[1.75rem] leading-tight", cor.texto)}>
                {rotulo}
              </p>
              {previsao && (
                <p className="mt-1 text-[0.95rem]">
                  Previsão: entre <b className={cor.texto}>{formatarJanelaHorario(pedido.pronto_estimado_em!)}</b>
                </p>
              )}
              <p className="mt-1 text-[0.9rem] text-ink-soft">{frase}</p>
              {semEstoque && (
                <p className="mt-1 text-[0.85rem] text-ink-soft">
                  A loja vai confirmar se consegue atender o seu pedido ou devolver o valor. Você não precisa pagar de novo.
                </p>
              )}
              {textoEstorno && <p className="mt-1 text-[0.85rem] text-ink-soft">{textoEstorno}</p>}
              {!cancelado && !semEstoque && (
                <div className="mt-5">
                  <Timeline status={pedido.status} entrega={entrega} entregaStatus={pedido.entrega_status} />
                </div>
              )}
            </section>

        {aCaminho && pedido.status === "finalizado" && <RastreioEntrega pedidoId={pedido.id} endereco={pedido.endereco_entrega ?? null} />}
        {entrega && entregaIfoodAtiva(pedido.entrega_dados?.ifood) && pedido.entrega_dados?.ifood?.trackingUrl && pedido.status !== "retirado" && (
          <div className="rounded-mv border border-line bg-card p-4 text-sm">
            <p className="font-extrabold text-sit-entrega">{rotuloEntregaIfood(pedido.entrega_dados.ifood.estado)}</p>
            {pedido.entrega_dados.ifood.codigo && (
              <p className="mt-1 text-ink-soft">Código para o entregador: <b className="text-dark">{pedido.entrega_dados.ifood.codigo}</b></p>
            )}
            <a href={pedido.entrega_dados.ifood.trackingUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block font-extrabold text-acao underline">
              Acompanhar a entrega no mapa
            </a>
          </div>
        )}
        {entrega && !aCaminho && ["recebido", "em_preparo", "finalizado"].includes(pedido.status) && <AvisoDoPedido lojaId={pedido.loja_id!} />}

        {entrega && pedido.endereco_entrega && (
          <div className="rounded-mv border border-line bg-card p-4 text-[0.88rem]">
            <p className="font-extrabold text-dark">Entrega em</p>
            <p className="mt-0.5 text-ink-soft">{formatarEndereco(pedido.endereco_entrega)}</p>
            {pedido.endereco_entrega.referencia && <p className="text-ink-soft">Referência: {pedido.endereco_entrega.referencia}</p>}
          </div>
        )}

            {!entrega && !cancelado && pedido.status !== "retirado" && (retirada?.endereco || whatsapp) && (
              <section className={cn(cartao, "p-4")}>
                <h2 className="font-display text-[1.1rem]">Retire em</h2>
                {retirada?.endereco && <p className="mt-1 text-[0.9rem] text-ink-soft">{retirada.endereco}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  {retirada?.endereco && (
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(retirada.endereco)}`}
                      target="_blank"
                      rel="noreferrer"
                      className={cn(botaoSecundario, "min-h-11")}
                    >
                      Abrir no mapa
                    </a>
                  )}
                  {whatsapp && (
                    <a href={`tel:${whatsapp}`} className={cn(botaoSecundario, "min-h-11")}>
                      Ligar para a loja
                    </a>
                  )}
                </div>
              </section>
            )}
          </div>

          <div className="flex flex-col gap-3 lg:sticky lg:top-20">
            <section className={cn(cartao, "p-4")}>
              <h2 className="mb-2 font-display text-[1.1rem]">Itens do pedido</h2>
          {pedido.itens.map((item) => (
            <div key={item.id} className="flex justify-between gap-4 py-1.5 text-[0.9rem] text-ink-soft">
              <span>
                {item.quantidade}x {formatNomeItemPedido(item.nome_produto_no_momento, item.tamanho_nome)}
                {(item.opcoes ?? []).map((o, idx) => (
                  <span key={idx} className="block text-[0.8rem]">
                    + {o.quantidade > 1 ? `${o.quantidade}x ` : ""}
                    {o.nome}
                  </span>
                ))}
              </span>
              <span className="font-bold text-dark">{formatMoney(item.preco_no_momento * item.quantidade)}</span>
            </div>
          ))}
          {taxaEntrega > 0 && (
            <div className="flex justify-between py-1.5 text-[0.9rem] text-ink-soft">
              <span>Taxa de entrega</span>
              <span className="font-bold text-dark">{formatMoney(taxaEntrega)}</span>
            </div>
          )}
          <div className="my-2.5 h-px bg-line" />
          <div className="flex justify-between text-[1.05rem] font-extrabold">
            <span>Total</span>
            <span>{formatMoney(pedido.valor_total)}</span>
          </div>
            </section>
            <Link href={href("/cardapio")} className={cn(botaoPrincipal, "w-full")}>
              Voltar ao cardápio
            </Link>
          </div>
        </div>

        <FeitoComMesaViva className="pt-8" />
      </div>
    </LojaShell>
  );
}
