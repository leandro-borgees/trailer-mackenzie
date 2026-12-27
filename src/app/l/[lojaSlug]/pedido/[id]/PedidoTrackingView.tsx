"use client";

import { numeroCurto } from "@/lib/pedidos/codigo";
import { useEffect, useRef, useState } from "react";
import { festejar } from "@/components/app/festejar";
import { rastrear } from "@/lib/pixel";
import { vibrar } from "@/lib/app/vibrar";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LojaShell } from "@/components/ui/LojaShell";
import { TituloPagina } from "../TituloPagina";
import { botaoPrincipal, botaoSecundario, cartao } from "@/components/cliente/botoes";
import { useCarrinhoPago } from "@/components/cliente/useCarrinhoPago";
import { FeitoComTeiFood } from "@/components/cliente/Marca";
import { IconePagamento } from "@/components/cliente/IconePagamento";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { COR_SITUACAO, situacaoDoPedido } from "@/components/cliente/situacao";
import { Timeline, formatarJanelaHorario } from "@/components/ui/Timeline";
import { formatDataHora, formatMoney, formatNomeItemPedido } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { createClient } from "@/lib/supabase/client";
import { useLoja } from "@/lib/loja/loja-context";
import { ConviteInstalar } from "@/components/app/ConviteInstalar";
import { linkWhatsapp } from "@/lib/loja/whatsapp-link";
import { cn } from "@/lib/cn";
import type { PedidoComItens, StatusPedido } from "@/lib/types";
import { ehEntregaPropria, formatarEndereco, type EntregaStatus } from "@/lib/entrega/pedido";
import { AvisoDoPedido, RastreioEntrega } from "./RastreioEntrega";
import { PagarPedido } from "./PagarPedido";
import { CenaDoPedido } from "@/components/cliente/CenaDoPedido";
import { cenaDoPedido } from "@/lib/app/cena";
import { AvaliarPedido } from "@/components/cliente/AvaliarPedido";
import { entregaIfoodAtiva, rotuloEntregaIfood } from "@/lib/ifood/shipping-tipos";
import { ROTULO_NA_ENTREGA, type FormaNaEntrega } from "@/lib/pagamento/na-entrega";

const mensagens: Record<string, string> = {
  aguardando_pagamento: "Aguardando o pagamento.",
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
  const { href, loja } = useLoja();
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
            const horarios = payload.new as { pronto_em?: string | null; saiu_em?: string | null; concluido_em?: string | null };
            const marcos = { pronto_em: horarios.pronto_em ?? null, saiu_em: horarios.saiu_em ?? null, concluido_em: horarios.concluido_em ?? null };
            const estornoNovo = { estorno_pendente_em: (payload.new.estorno_pendente_em ?? null) as string | null, estorno_feito_em: (payload.new.estorno_feito_em ?? null) as string | null };
            setPedido((atual) => ({ ...atual, ...marcos, ...estornoNovo, entrega_dados: (payload.new.entrega_dados ?? atual.entrega_dados ?? null) as typeof atual.entrega_dados, status: novoStatus, pronto_estimado_em: prontoEstimadoEm, entrega_status: novaEntrega, estoque_pendente_em: pendente }));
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
  const aPagar = pedido as { recebimento_pendente?: boolean; troco_para?: number | null };
  const aguardandoAceite = pedido.status === "recebido" && !!aPagar.recebimento_pendente;
  const aCaminho = entrega && pedido.entrega_status === "a_caminho";
  const pronto = pedido.status === "finalizado";
  const { rotulo, situacao } = situacaoDoPedido({ status: pedido.status, entrega, entregaStatus: pedido.entrega_status, semEstoque, aguardandoAceite });
  const cor = COR_SITUACAO[situacao];
  const cena = semEstoque ? "espera" : cenaDoPedido({ status: pedido.status, entrega, entregaStatus: pedido.entrega_status });
  const taxaEntrega = entrega ? Number(pedido.taxa_entrega ?? 0) : 0;
  const previsao = pedido.status === "em_preparo" && pedido.pronto_estimado_em;
  const numero = numeroCurto(pedido);
  const telefone = retirada?.telefone?.replace(/\D/g, "");
  const whatsapp = linkWhatsapp(telefone, `Olá! Sobre o meu pedido #${numero} em ${nomeLoja}.`);
  const horarios = pedido as { pronto_em?: string | null; saiu_em?: string | null; concluido_em?: string | null };
  // só afirma pagamento quando o pedido já passou dele
  const pago = !cancelado && !aPagar.recebimento_pendente && (pedido.status !== "aguardando_pagamento" || semEstoque);
  const selo = pago && pedido.pagamento_metodo ? ({ pix: "Pix confirmado", credito: "Crédito confirmado", debito: "Débito confirmado" } as Record<string, string>)[pedido.pagamento_metodo] ?? null : null;
  const frase = aguardandoAceite
    ? "Pedido enviado. Falta a loja aceitar."
    : pronto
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

  const painel = cn(cartao, "p-4 shadow-(--mv-sombra) lg:p-5");
  const linha = "flex justify-between gap-4 border-b border-line py-3 text-[0.9rem]";

  // compra para o Pixel: pedido já aceito, de hoje, uma vez por aparelho
  useEffect(() => {
    if (cancelado || aguardandoAceite || pedido.status === "aguardando_pagamento") return;
    if (Date.now() - new Date(pedido.criado_em).getTime() > 86_400_000) return;
    try {
      const chave = `mv-compra-${pedido.id}`;
      if (localStorage.getItem(chave)) return;
      localStorage.setItem(chave, "1");
    } catch {
      return;
    }
    rastrear("Purchase", { value: pedido.valor_total, currency: "BRL" });
  }, [cancelado, aguardandoAceite, pedido.status, pedido.criado_em, pedido.id, pedido.valor_total]);

  // comemora o pedido confirmado (não o que ainda espera a loja aceitar) e avisa no toque cada etapa nova
  const confirmado = useRef<HTMLParagraphElement>(null);
  const comemorar = recemFeito && !aguardandoAceite && (pedido.status === "recebido" || pedido.status === "em_preparo");
  useEffect(() => {
    const onde = confirmado.current?.parentElement;
    if (comemorar && onde) festejar(pedido.id, onde);
  }, [comemorar, pedido.id]);
  const rotuloAnterior = useRef(rotulo);
  useEffect(() => {
    if (rotuloAnterior.current !== rotulo) vibrar([15, 60, 15]);
    rotuloAnterior.current = rotulo;
  }, [rotulo]);

  return (
    <LojaShell>
      <div className="mx-auto max-w-[640px] pb-10 lg:max-w-[1120px]">
        <TituloPagina titulo={`Pedido #${numero}`} apoio={nomeLoja} voltar={href("/pedido")} />

        {recemFeito && (pedido.status === "recebido" || pedido.status === "em_preparo") && (
          <p ref={confirmado} role="status" className="mv-feito mx-4 mb-3 flex items-center gap-3 rounded-mv bg-sit-pronto-suave px-4 py-3 text-[0.9rem] font-bold text-sit-pronto lg:mx-6">
            <svg aria-hidden viewBox="0 0 24 24" className="size-9 flex-none" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10.5" pathLength="1" />
              <path d="M7 12.5l3.4 3.4L17.2 9" pathLength="1" />
            </svg>
            Pedido {aguardandoAceite ? "enviado" : "confirmado"}! Total de {formatMoney(pedido.valor_total)}.
          </p>
        )}

        {!cancelado && pedido.status !== "aguardando_pagamento" && <ConviteInstalar chave={loja.slug} className="mx-4 mb-3 lg:mx-6" />}

        <div className="flex flex-col gap-3 px-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:px-6">
          <div className="mv-cascata flex min-w-0 flex-col gap-3">
            {/* a caminho: a hora de chegada e o mapa vêm antes de tudo */}
            {aCaminho && pedido.status === "finalizado" && <RastreioEntrega pedidoId={pedido.id} endereco={pedido.endereco_entrega ?? null} />}
            <section className={painel}>
              {/* a chave faz a cena entrar de novo a cada etapa */}
              {cena && <CenaDoPedido key={cena} cena={cena} />}
              <h2 aria-live="polite" className="font-display text-[1.2rem] leading-snug">
                {/* a chave faz a frase entrar de novo quando o status muda ao vivo */}
                <span key={frase} className="mv-troca block">{frase}</span>
              </h2>
              <p className={cn("mt-3 w-fit rounded-md px-2.5 py-1 text-[0.75rem] font-extrabold", cor.selo)}>{rotulo}</p>
              {pedido.origem_dados?.agendado_para && (
                <p className="mt-2 text-[0.95rem] font-extrabold">Agendado para {formatDataHora(pedido.origem_dados.agendado_para)}</p>
              )}
              {previsao && (
                <p className="mt-3">
                  <span className="block text-[0.85rem] font-bold text-ink-soft">{entrega ? "Fica pronto para sair entre " : "Fica pronto entre "}</span>
                  <span className="block font-display text-[2.25rem] leading-tight tabular-nums">{formatarJanelaHorario(pedido.pronto_estimado_em!).replace(" e ", " – ")}</span>
                </p>
              )}
              {semEstoque && (
                <p className="mt-2 text-[0.85rem] text-ink-soft">
                  A loja vai confirmar se consegue atender o seu pedido ou devolver o valor. Você não precisa pagar de novo.
                </p>
              )}
              {textoEstorno && <p className="mt-2 text-[0.85rem] text-ink-soft">{textoEstorno}</p>}
              {aPagar.recebimento_pendente && !cancelado && (
                <p className="mt-2 text-[0.95rem] font-extrabold">
                  Você paga {entrega ? "na entrega" : "na retirada"}: {formatMoney(pedido.valor_total)}
                  {pedido.pagamento_metodo ? ` · ${ROTULO_NA_ENTREGA[pedido.pagamento_metodo as FormaNaEntrega] ?? ""}` : ""}
                  {aPagar.troco_para ? ` · troco para ${formatMoney(Number(aPagar.troco_para))}` : ""}
                </p>
              )}
              {!cancelado && !semEstoque && !aguardandoAceite && (
                <div className="mt-3">
                  <Timeline
                    status={pedido.status}
                    entrega={entrega}
                    entregaStatus={pedido.entrega_status}
                    horarios={{ recebido: pedido.criado_em, pronto: horarios.pronto_em, saiu: horarios.saiu_em, concluido: horarios.concluido_em }}
                  />
                </div>
              )}
            </section>

            {/* contato logo abaixo do andamento, onde o polegar alcança */}
            {whatsapp && (
              <a href={whatsapp} target="_blank" rel="noreferrer" className={cn(botaoSecundario, "min-h-11 w-full")}>
                <ChannelLogo origem="whatsapp" altura={20} />
                Falar com a loja no WhatsApp
              </a>
            )}

            {isSupabaseConfigured && pedido.status === "aguardando_pagamento" && !semEstoque && pedido.origem === "proprio" && (
              <PagarPedido pedidoId={pedido.id} onCancelado={() => setPedido((a) => ({ ...a, status: "cancelado" }))} />
            )}

            {entrega && entregaIfoodAtiva(pedido.entrega_dados?.ifood) && pedido.entrega_dados?.ifood?.trackingUrl && pedido.status !== "retirado" && (
              <div className={cn(painel, "text-sm")}>
                <p className="flex items-center gap-2 font-extrabold text-sit-entrega">
                  <ChannelLogo origem="ifood" altura={20} />
                  {rotuloEntregaIfood(pedido.entrega_dados.ifood.estado)}
                </p>
                {pedido.entrega_dados.ifood.codigo && (
                  <p className="mt-1 text-ink-soft">
                    Código para o entregador: <b className="text-dark">{pedido.entrega_dados.ifood.codigo}</b>
                  </p>
                )}
                <a
                  href={pedido.entrega_dados.ifood.trackingUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-flex min-h-11 items-center font-extrabold text-acao underline"
                >
                  Acompanhar a entrega no mapa
                </a>
              </div>
            )}
            {entrega && !aCaminho && ["recebido", "em_preparo", "finalizado"].includes(pedido.status) && <AvisoDoPedido lojaId={pedido.loja_id!} />}
          </div>

          <div className="mv-cascata flex min-w-0 flex-col gap-3">
            <section className={painel}>
              <h2 className="font-display text-[1.2rem]">Detalhes do pedido</h2>
              {entrega && pedido.endereco_entrega && (
                <div className={cn(linha, "flex-col gap-0.5")}>
                  <p className="font-extrabold">Entrega em</p>
                  <p className="text-ink-soft">{formatarEndereco(pedido.endereco_entrega)}</p>
                  {pedido.endereco_entrega.referencia && <p className="text-ink-soft">Referência: {pedido.endereco_entrega.referencia}</p>}
                </div>
              )}
              {pedido.itens.map((item) => (
                <div key={item.id} className={linha}>
                  <span className="min-w-0 break-words">
                    {item.quantidade}x {formatNomeItemPedido(item.nome_produto_no_momento, item.tamanho_nome)}
                    {(item.opcoes ?? []).map((o, idx) => (
                      <span key={idx} className="block text-[0.8rem] text-ink-soft">
                        + {o.quantidade > 1 ? `${o.quantidade}x ` : ""}
                        {o.nome}
                      </span>
                    ))}
                    {item.observacoes && <span className="block text-[0.8rem] text-ink-soft">Obs: {item.observacoes}</span>}
                  </span>
                  <span className="flex-none">{formatMoney(item.preco_no_momento * item.quantidade)}</span>
                </div>
              ))}
              {pedido.observacao && <p className="border-b border-line py-3 text-[0.85rem] break-words text-ink-soft">Sua observação: {pedido.observacao}</p>}
              {taxaEntrega > 0 && (
                <div className={linha}>
                  <span>Taxa de entrega</span>
                  <span className="flex-none">{formatMoney(taxaEntrega)}</span>
                </div>
              )}
              {Number(pedido.cupom_desconto ?? 0) > 0 && (
                <div className={linha}>
                  <span>Desconto</span>
                  <span className="flex-none">-{formatMoney(Number(pedido.cupom_desconto))}</span>
                </div>
              )}
              <div className="flex justify-between gap-4 pt-3 text-[1.05rem] font-extrabold">
                <span>Total</span>
                <span>{formatMoney(pedido.valor_total)}</span>
              </div>
              {selo && (
                <p className="mt-3 flex w-fit items-center gap-2 rounded-md bg-sit-pronto-suave px-2.5 py-1 text-[0.75rem] font-extrabold text-sit-pronto">
                  <IconePagamento forma={pedido.pagamento_metodo as "pix" | "credito" | "debito"} className={pedido.pagamento_metodo === "pix" ? "h-6 w-14 rounded-md px-1" : "h-5 w-7"} />
                  {selo}
                </p>
              )}
            </section>

            {!entrega && !cancelado && pedido.status !== "retirado" && (retirada?.endereco || telefone) && (
              <section className={painel}>
                <h2 className="font-display text-[1.2rem]">Retire em</h2>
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
                  {telefone && (
                    <a href={`tel:${telefone}`} className={cn(botaoSecundario, "min-h-11")}>
                      Ligar para a loja
                    </a>
                  )}
                </div>
              </section>
            )}

            {pedido.status === "retirado" && <AvaliarPedido pedidoId={pedido.id} clienteId={pedido.cliente_id ?? null} />}

            <Link href={href("/cardapio")} transitionTypes={["mv-tras"]} className={cn(botaoPrincipal, "w-full")}>
              Voltar ao cardápio
            </Link>
          </div>
        </div>

        <FeitoComTeiFood className="pt-8" />
      </div>
    </LojaShell>
  );
}
