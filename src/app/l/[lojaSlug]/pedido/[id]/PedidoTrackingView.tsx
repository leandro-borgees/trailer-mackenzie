"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { LojaShell } from "@/components/ui/LojaShell";
import { TopBackButton } from "@/components/ui/TopBackButton";
import { Timeline, formatarJanelaHorario } from "@/components/ui/Timeline";
import { IconCheck } from "@/components/icons";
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

export function PedidoTrackingView({ pedido: pedidoInicial, nomeLoja }: { pedido: PedidoComItens; nomeLoja: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { href } = useLoja();
  const [pedido, setPedido] = useState(pedidoInicial);
  const [confirmacaoVisivel, setConfirmacaoVisivel] = useState(searchParams.get("novo") === "1");
  const cancelado = pedido.status === "cancelado";
  // pagamento aprovado quando o produto já tinha esgotado: a loja decide se atende ou estorna
  const semEstoque = pedido.status === "aguardando_pagamento" && !!(pedido as { estoque_pendente_em?: string | null }).estoque_pendente_em;

  const estorno = pedido as { estorno_pendente_em?: string | null; estorno_feito_em?: string | null };
  const textoEstorno = !cancelado || !estorno.estorno_pendente_em
    ? null
    : estorno.estorno_feito_em
      ? "A loja informou que já devolveu o valor pago. O prazo para aparecer depende do seu banco ou cartão."
      : "Seu pagamento foi recebido e a loja ainda precisa devolver o valor. Você não precisa pagar de novo.";

  function fecharConfirmacao() {
    setConfirmacaoVisivel(false);
    router.replace(href(`/pedido/${pedido.id}`));
  }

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

  if (confirmacaoVisivel && !cancelado && !semEstoque) {
    return (
      <LojaShell>
        <div className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
          <span className="flex h-16 w-16 flex-none items-center justify-center rounded-full bg-green-tint text-green">
            <IconCheck className="h-8 w-8" />
          </span>
          <h1 className="mt-5 font-display text-2xl font-bold">Pedido confirmado!</h1>
          <p className="mt-1.5 max-w-64 text-[0.9rem] text-ink-soft">
            Recebemos seu pedido e já avisamos a cozinha. Total de {formatMoney(pedido.valor_total)}.
          </p>

          <div className="mt-8 flex w-full max-w-72 flex-col gap-3">
            <button
              type="button"
              onClick={fecharConfirmacao}
              className="rounded-full bg-orange py-3.5 text-[0.95rem] font-extrabold text-white shadow-[0_10px_22px_-6px_rgba(217,105,14,.55)] active:bg-orange-deep"
            >
              Acompanhar pedido
            </button>
            <Link
              href={href("/cardapio")}
              className="cartao-suave rounded-full py-3.5 text-center text-[0.95rem] font-extrabold text-dark no-underline"
            >
              Voltar ao cardápio
            </Link>
          </div>
        </div>
      </LojaShell>
    );
  }

  const entrega = ehEntregaPropria(pedido);
  const aCaminho = entrega && pedido.entrega_status === "a_caminho";
  const pronto = pedido.status === "finalizado";
  const rotuloStatus: Record<string, string> = {
    aguardando_pagamento: "Aguardando pagamento",
    recebido: "Pedido recebido",
    em_preparo: "Em preparo",
    finalizado: entrega ? (aCaminho ? "Saiu para entrega" : "Pronto, saindo para entrega") : "Pronto para retirada",
    retirado: entrega ? "Entregue" : "Retirado",
    cancelado: "Cancelado",
  };
  const taxaEntrega = entrega ? Number(pedido.taxa_entrega ?? 0) : 0;
  const previsao = pedido.status === "em_preparo" && pedido.pronto_estimado_em;

  return (
    <LojaShell>
      <div className="pb-10">
        <header className="relative overflow-hidden bg-dark px-5 pt-4 pb-8 text-center text-white">
          <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-linear-to-r from-orange to-grad-bottom" />
          <div className="flex items-center justify-between">
            <TopBackButton href={href("/pedido")} variant="inline" />
            <span className="text-[0.8rem] font-bold text-white/70">{nomeLoja}</span>
            <span className="w-[38px]" />
          </div>
          <p className="mt-6 text-[0.72rem] font-extrabold tracking-wide text-orange uppercase">
            {pronto ? (aCaminho ? "A caminho" : "Pedido pronto") : "Seu pedido"}
          </p>
          <p className="mt-1 font-display text-[2.6rem] leading-none font-bold tabular-nums">#{pedido.id.slice(0, 8)}</p>
          <div
            className={cn(
              "mx-auto mt-5 inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-[0.92rem] font-extrabold",
              cancelado ? "bg-red-tint text-red" : "bg-green-tint text-green",
            )}
          >
            {semEstoque ? "Pagamento recebido" : rotuloStatus[pedido.status]}
          </div>
          {previsao && (
            <p className="mt-4 text-[0.95rem] font-extrabold">
              Previsão: entre <span className="text-orange">{formatarJanelaHorario(pedido.pronto_estimado_em!)}</span>
            </p>
          )}
        </header>

        <div className="mx-auto max-w-[640px] lg:grid lg:max-w-[1100px] lg:grid-cols-2 lg:items-start lg:gap-2 lg:pt-4">
        <div>
        <div className="px-5 pt-6">
          <div
            className={cn(
              "mb-7 rounded-xl border px-4 py-3.5",
              cancelado ? "border-red/30 bg-red-tint" : "border-green/30 bg-green-tint",
            )}
          >
            <p className={cn("text-[0.95rem] font-extrabold", cancelado ? "text-red" : "text-green")}>
              {pronto ? (entrega ? (aCaminho ? "Seu pedido saiu para entrega!" : "Seu pedido está pronto e já vai sair.") : "Pode vir buscar!") : entrega && pedido.status === "retirado" ? "Pedido entregue. Bom apetite!" : semEstoque ? "Recebemos seu pagamento, mas um item acabou de esgotar." : mensagens[pedido.status]}
            </p>
            {semEstoque && (
              <p className="mt-1 text-[0.85rem] leading-relaxed text-ink-soft">
                A loja vai confirmar se consegue atender o seu pedido ou devolver o valor. Você não precisa pagar de novo.
              </p>
            )}
            {textoEstorno && <p className="mt-1 text-[0.85rem] leading-relaxed text-ink-soft">{textoEstorno}</p>}
            {pronto && !entrega && (
              <p className="mt-1 text-[0.85rem] leading-relaxed text-ink-soft">
                Mostre o pedido #{pedido.id.slice(0, 8)} no balcão. Ele está reservado pra você.
              </p>
            )}
          </div>
        </div>

        {aCaminho && pedido.status === "finalizado" && <RastreioEntrega pedidoId={pedido.id} endereco={pedido.endereco_entrega ?? null} />}
        {entrega && entregaIfoodAtiva(pedido.entrega_dados?.ifood) && pedido.entrega_dados?.ifood?.trackingUrl && pedido.status !== "retirado" && (
          <div className="mt-3 rounded-2xl bg-white p-4 text-sm shadow-sm">
            <p className="font-extrabold text-dark">{rotuloEntregaIfood(pedido.entrega_dados.ifood.estado)}</p>
            {pedido.entrega_dados.ifood.codigo && (
              <p className="mt-1 text-ink-soft">Código para o entregador: <b className="text-dark">{pedido.entrega_dados.ifood.codigo}</b></p>
            )}
            <a href={pedido.entrega_dados.ifood.trackingUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block font-extrabold text-orange-deep underline">
              Acompanhar a entrega no mapa
            </a>
          </div>
        )}
        {entrega && !aCaminho && ["recebido", "em_preparo", "finalizado"].includes(pedido.status) && <AvisoDoPedido lojaId={pedido.loja_id!} />}

        {entrega && pedido.endereco_entrega && (
          <div className="mx-5 mb-5 rounded-xl border border-line bg-card px-4 py-3.5 text-[0.88rem]">
            <p className="font-extrabold text-dark">Entrega em</p>
            <p className="mt-0.5 text-ink-soft">{formatarEndereco(pedido.endereco_entrega)}</p>
            {pedido.endereco_entrega.referencia && <p className="text-ink-soft">Referência: {pedido.endereco_entrega.referencia}</p>}
          </div>
        )}

        {!cancelado && !semEstoque && <Timeline status={pedido.status} prontoEstimadoEm={pedido.pronto_estimado_em} entrega={entrega} entregaStatus={pedido.entrega_status} />}

        </div>

        <div className="mx-5 rounded-xl border border-line bg-card px-4 py-4 lg:mt-6">
          <div className="mb-2 font-display text-[1.25rem] font-bold">Itens do pedido</div>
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
        </div>
        </div>

        <p className="mt-6 px-5 text-center text-[0.75rem] text-ink-soft">
          {entrega ? "Entrega" : "Retirada no local"} · Feito com <span className="font-extrabold text-dark">MesaViva</span>
        </p>
      </div>
    </LojaShell>
  );
}
