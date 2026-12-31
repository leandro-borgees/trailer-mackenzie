"use client";

// Peças compartilhadas entre "Pedidos Novos" e "Pedidos Históricos".
import type { ReactNode } from "react";
import { AlertTriangle, CalendarClock, ChevronDown, MapPin, Wallet } from "lucide-react";
import { ChannelLogo } from "@/components/admin/teifood/origem-badge";
import { COR_SITUACAO, FUNDO_SITUACAO, type Situacao } from "@/components/admin/teifood/shared";
import { etapaDoPedido } from "@/lib/pedidos/quadro";
import { formatDataHora, formatHora, formatMoney, formatNomeItemPedido } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { PedidoAdmin, StatusPedido } from "@/lib/types";
import { ehEntregaPropria, formatarEndereco, linkMapa, rotuloStatusPedido } from "@/lib/entrega/pedido";
import { textoCupom } from "@/lib/integracoes/cupom";
import { CustoEntregaCampo } from "./CustoEntregaCampo";
import { MotivoCancelamento } from "./MotivoCancelamento";
import { nomeOrigem } from "@/lib/integracoes/origens";
import { ROTULO_NA_ENTREGA } from "@/lib/pagamento/na-entrega";
import { ReceberNaEntrega } from "./ReceberNaEntrega";

export const statusLabel: Record<StatusPedido, string> = {
  aguardando_pagamento: "Aguardando pagamento",
  recebido: "Recebido",
  em_preparo: "Em preparo",
  finalizado: "Aguardando retirada",
  retirado: "Retirado",
  cancelado: "Cancelado",
};

/** Classes do DialogContent pra abrir o detalhe como painel lateral (tela cheia no celular). */
export const painelLateral =
  "mv-gaveta left-auto right-0 top-0 h-dvh max-h-none w-full max-w-xl translate-x-0 translate-y-0 content-start overflow-y-auto rounded-none p-5 sm:rounded-l-xl";

/** Situação do pedido: decide a cor do texto. Sempre aparece junto do rótulo. */
export function situacaoDoPedido(p: PedidoAdmin): Situacao {
  if (p.status === "cancelado") return "erro";
  if (p.status === "aguardando_pagamento") return "pendente";
  if (p.status === "retirado") return "concluido";
  const etapa = etapaDoPedido(p);
  return etapa === "entrega" ? "entrega" : etapa === "pronto" ? "pronto" : etapa === "novos" ? "pendente" : "preparo";
}

export function SeloStatus({ pedido }: { pedido: PedidoAdmin }) {
  const externo = pedido.origem === "ifood" || pedido.origem === "99food";
  // "novo" (esperando aceite) usa a mesma mostarda da coluna, pra não se confundir com "em preparo"
  const novo = etapaDoPedido(pedido) === "novos";
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-extrabold", novo ? "bg-destaque text-titulo" : FUNDO_SITUACAO[situacaoDoPedido(pedido)])}>
      {externo && pedido.status === "retirado" ? "Concluído" : rotuloStatusPedido(pedido)}
    </span>
  );
}

/** Bloco recolhido do detalhe (dados que raramente se consultam). */
export function Recolhido({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <details className="group rounded-lg border border-admin-border">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 text-sm font-bold [&::-webkit-details-marker]:hidden">
        {titulo}
        <ChevronDown className="size-4 shrink-0 text-admin-muted-foreground group-open:rotate-180" />
      </summary>
      <div className="space-y-2 border-t border-admin-border px-4 py-3 text-sm">{children}</div>
    </details>
  );
}

export const metodoLabel: Record<string, string> = {
  ...ROTULO_NA_ENTREGA,
  dinheiro: "Dinheiro",
  fiado: "Fiado",
  misto: "Dividido",
  pix: "Pix",
  debito: "Débito",
  credito: "Crédito",
};

const origemCancelamento: Record<string, string> = { CONSUMER: "pelo cliente", RESTAURANT: "pela loja", IFOOD: "pelo iFood", "99FOOD": "pela 99Food", COURIER: "pelo entregador", AUTO: "pelo sistema" };
function rotuloOrigemCancelamento(origem: string): string {
  return origemCancelamento[origem.toUpperCase()] ?? `por ${origem.toLowerCase()}`;
}

export function resumoItens(p: PedidoAdmin) {
  return p.itens
    .map((i) => `${i.quantidade}x ${formatNomeItemPedido(i.nome_produto_no_momento, i.tamanho_nome)}`)
    .join(", ");
}

export function formatarDecorrido(iso: string, agora: number): string {
  const min = Math.max(0, Math.floor((agora - new Date(iso).getTime()) / 60_000));
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.floor(h / 24)} d`;
}

/** Só os dígitos do celular, com 55 na frente, pro link do WhatsApp. */
function linkWhats(celular: string): string {
  const d = celular.replace(/\D/g, "");
  return `https://wa.me/${d.startsWith("55") ? d : `55${d}`}`;
}

function Linha({ rotulo, valor }: { rotulo: string; valor: ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-admin-muted-foreground">{rotulo}</span>
      <span className="min-w-0 break-words text-right font-semibold">{valor}</span>
    </div>
  );
}

/** Corpo do detalhe do pedido, em ordem fixa: itens, cliente, entrega, valores e o que é raro (recolhido). */
export function DetalhePedidoCorpo({
  pedido,
  totalPedidosDoCliente,
  avisos,
  entrega,
}: {
  pedido: PedidoAdmin;
  totalPedidosDoCliente?: number;
  /** avisos sobre os itens (estoque, embalagem), mostrados junto deles */
  avisos?: ReactNode;
  /** ações e andamento da entrega, dentro do bloco Entrega */
  entrega?: ReactNode;
}) {
  const subtotal = pedido.itens.reduce((s, i) => s + i.preco_no_momento * i.quantidade, 0);
  const qtdItens = pedido.itens.reduce((s, i) => s + i.quantidade, 0);
  const externo = pedido.origem === "ifood" || pedido.origem === "99food";
  const dados = pedido.origem_dados;
  const entregaPropria = ehEntregaPropria(pedido);
  const enderecoPropria = entregaPropria ? pedido.endereco_entrega : null;
  const taxaEntrega = entregaPropria ? (pedido.taxa_entrega ?? 0) : (dados?.taxa_entrega ?? 0);
  // desconto/ajuste (cupom, benefício do iFood): o que sobra entre total e itens + entrega.
  const taxaServico = dados?.taxa_servico ?? 0;
  const outrasTaxas = [
    ["Taxa de pedido mínimo", dados?.taxa_pedido_minimo ?? 0],
    ["Gorjeta", dados?.gorjeta ?? 0],
  ] as const;
  const ajuste = externo ? pedido.valor_total - subtotal - taxaEntrega - taxaServico - outrasTaxas.reduce((s, [, v]) => s + v, 0) : 0;
  const chip = "flex items-center gap-1.5 rounded-full bg-admin-muted px-3 py-1.5 text-xs font-bold";
  const titulo = "text-sm font-extrabold";
  const modalidadeTexto = entregaPropria
    ? `Entrega${pedido.distancia_km != null ? ` · ${Number(pedido.distancia_km).toFixed(1).replace(".", ",")} km` : ""}`
    : externo && dados?.tipo === "entrega"
      ? `Entrega (${dados.entregue_por === "MERCHANT" && pedido.origem === "99food" ? "da loja, 99Food" : nomeOrigem(pedido.origem!)})`
      : "Retirada no balcão";
  const e99 = externo && pedido.origem === "99food" ? dados : null;
  const temDadosCanal = externo && (!!dados?.documento || (!!e99 && !!(pedido.origem_codigo || e99.pedido_externo || e99.localizador || (e99.link_confirmacao && pedido.status !== "cancelado"))));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <span className={chip}>
          <CalendarClock className="size-3.5 text-admin-muted-foreground" />
          {formatDataHora(pedido.criado_em)}
        </span>
        {dados?.agendado_para && (
          <span className={cn(chip, "bg-sit-pendente-suave text-sit-pendente")}>
            <CalendarClock className="size-3.5" />
            Agendado para {formatDataHora(dados.agendado_para)}
          </span>
        )}
        {totalPedidosDoCliente === 1 && <span className={cn(chip, "bg-acao-suave text-acao")}>Primeiro pedido na loja!</span>}
      </div>

      {externo && pedido.status === "cancelado" && (dados?.cancelamento?.origem || dados?.cancelamento?.motivo) && (
        <p className="flex items-start gap-2 rounded-lg bg-sit-erro-suave px-4 py-3 text-sm text-sit-erro">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            Cancelado{dados.cancelamento?.origem ? ` ${rotuloOrigemCancelamento(dados.cancelamento.origem)}` : ""}
            {dados.cancelamento?.motivo ? `: ${dados.cancelamento.motivo}` : ""}
          </span>
        </p>
      )}

      <section aria-label="Itens" className="space-y-2">
        <h3 className={titulo}>Itens do pedido ({qtdItens})</h3>
        <ul className="divide-y divide-admin-border rounded-lg border border-admin-border">
          {pedido.itens.map((i) => (
            <li key={i.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-3 px-4 py-3">
              <b className="tabular-nums">{i.quantidade}×</b>
              <div className="min-w-0 break-words">
                <p className="font-semibold">{formatNomeItemPedido(i.nome_produto_no_momento, i.tamanho_nome)}</p>
                {i.opcoes?.map((o, idx) => (
                  <p key={idx} className="text-xs text-admin-muted-foreground">
                    + {o.quantidade > 1 ? `${o.quantidade}x ` : ""}
                    {o.nome}
                  </p>
                ))}
                {i.observacoes && (
                  <p className="mt-1 flex items-start gap-1.5 rounded-md bg-sit-pendente-suave px-2 py-1 text-xs font-bold text-sit-pendente">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                    {i.observacoes}
                  </p>
                )}
              </div>
              <b className="text-sm tabular-nums">{formatMoney(i.preco_no_momento * i.quantidade)}</b>
            </li>
          ))}
        </ul>
        {pedido.observacao && (
          <p className="flex items-start gap-2 rounded-lg bg-sit-pendente-suave px-4 py-3 text-sm font-semibold text-sit-pendente">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0 break-words">{pedido.observacao}</span>
          </p>
        )}
        {externo && dados?.observacoes && (
          <p className="flex items-start gap-2 rounded-lg bg-sit-pendente-suave px-4 py-3 text-sm font-semibold text-sit-pendente">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            {dados.observacoes}
          </p>
        )}
        {e99?.talheres != null && <p className="text-sm font-bold">{e99.talheres ? "Enviar talheres" : "Sem talheres"}</p>}
        {avisos}
      </section>

      <section aria-label="Cliente" className="space-y-1.5 text-sm">
        <h3 className={titulo}>Cliente</h3>
        <p className="font-semibold">{pedido.cliente_nome}</p>
        {pedido.cliente_celular && (
          <p className="flex flex-wrap items-center gap-x-3">
            <span className="tabular-nums">{pedido.cliente_celular}</span>
            <a href={linkWhats(pedido.cliente_celular)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 font-bold text-admin-primary underline">
              <ChannelLogo origem="whatsapp" altura={16} /> Chamar no WhatsApp
            </a>
          </p>
        )}
        {enderecoPropria && (
          <div className="space-y-1">
            <p className="flex items-start gap-2">
              <MapPin className="mt-0.5 size-4 shrink-0 text-admin-muted-foreground" />
              {formatarEndereco(enderecoPropria)}
            </p>
            {enderecoPropria.referencia && <p className="pl-6 text-admin-muted-foreground">Referência: {enderecoPropria.referencia}</p>}
            <a href={linkMapa(enderecoPropria)} target="_blank" rel="noreferrer" className="ml-6 inline-flex min-h-11 items-center font-bold text-admin-primary underline">
              Abrir no mapa
            </a>
          </div>
        )}
        {externo && dados?.tipo === "entrega" && dados.endereco && (
          <p className="flex items-start gap-2">
            <MapPin className="mt-0.5 size-4 shrink-0 text-admin-muted-foreground" />
            {dados.endereco}
          </p>
        )}
      </section>

      <section aria-label="Entrega" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className={cn(titulo, "flex items-center gap-2")}>
            {externo && !entregaPropria && dados?.tipo === "entrega" && <ChannelLogo origem={pedido.origem} altura={18} />}
            {modalidadeTexto}
          </h3>
          {pedido.status === "em_preparo" && pedido.pronto_estimado_em && (
            <span className={cn("text-sm font-extrabold", COR_SITUACAO.preparo)}>Pronto às {formatHora(pedido.pronto_estimado_em)}</span>
          )}
        </div>
        {(e99?.codigo_retirada || (externo && dados?.codigo_coleta)) && (
          <div className="rounded-lg bg-admin-muted px-4 py-3 text-sm font-extrabold">
            {e99?.codigo_retirada && <p>Código de retirada: {e99.codigo_retirada}</p>}
            {externo && dados?.codigo_coleta && <p>Código de coleta: {dados.codigo_coleta}</p>}
          </div>
        )}
        {entrega}
      </section>

      <section aria-label="Valores" className="space-y-1.5 text-sm">
        <h3 className={titulo}>Valores</h3>
        <Linha rotulo="Valor dos itens" valor={formatMoney(subtotal)} />
        {(externo || entregaPropria) && taxaEntrega > 0 && <Linha rotulo="Taxa de entrega" valor={formatMoney(taxaEntrega)} />}
        {Number(dados?.desconto?.valor ?? 0) > 0 && <Linha rotulo="Desconto no caixa" valor={`-${formatMoney(Number(dados!.desconto!.valor))}`} />}
        {Number(pedido.cupom_desconto ?? 0) > 0 && <Linha rotulo="Cupom ou cashback" valor={`-${formatMoney(Number(pedido.cupom_desconto))}`} />}
        {externo && taxaServico > 0 && <Linha rotulo="Taxa de serviço" valor={formatMoney(taxaServico)} />}
        {externo && outrasTaxas.filter(([, v]) => v > 0).map(([rotulo, v]) => <Linha key={rotulo} rotulo={rotulo} valor={formatMoney(v)} />)}
        {externo && dados?.cupom && <p className="font-semibold">{textoCupom(dados.cupom)}</p>}
        {Math.abs(ajuste) >= 0.01 && <Linha rotulo="Descontos / ajustes" valor={formatMoney(ajuste)} />}
        <p className="flex items-center gap-2 text-admin-muted-foreground">
          <Wallet className="size-4" />
          {externo
            ? (dados?.pagamento ?? `Pagamento pelo ${nomeOrigem(pedido.origem!)}`)
            : pedido.pagamento_metodo
              ? metodoLabel[pedido.pagamento_metodo]
              : pedido.pagamento_gateway}
          {dados?.a_receber && pedido.status !== "cancelado" && <b className="text-admin-foreground">· receber na entrega (Caixa)</b>}
        </p>
        <div className="flex justify-between border-t border-admin-border pt-2 text-lg font-extrabold tabular-nums">
          <span>Total</span>
          <span>{formatMoney(pedido.valor_total)}</span>
        </div>
        {pedido.pagamento_gateway === "na_entrega" && pedido.status !== "cancelado" && <ReceberNaEntrega key={pedido.id} pedido={pedido} />}
        {pedido.status === "cancelado" && !externo && <MotivoCancelamento pedidoId={pedido.id} />}
      </section>

      {temDadosCanal && (
        <Recolhido titulo="Dados do canal">
          {e99 && pedido.origem_codigo && <Linha rotulo="Pedido nº" valor={pedido.origem_codigo} />}
          {e99?.pedido_externo && <Linha rotulo="ID 99Food" valor={e99.pedido_externo} />}
          {e99?.localizador && <Linha rotulo="Localizador" valor={e99.localizador} />}
          {dados?.documento && <Linha rotulo="CPF/CNPJ na nota" valor={dados.documento} />}
          {e99?.link_confirmacao && pedido.status !== "cancelado" && (
            <a href={e99.link_confirmacao} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 font-bold text-admin-primary underline">
              <ChannelLogo origem="99food" altura={18} /> Confirmar entrega na 99
            </a>
          )}
        </Recolhido>
      )}
      {entregaPropria && pedido.origem !== "balcao" && pedido.loja_id && pedido.status !== "aguardando_pagamento" && (
        <Recolhido titulo="Dados internos">
          <CustoEntregaCampo lojaId={pedido.loja_id} pedidoId={pedido.id} />
        </Recolhido>
      )}
    </div>
  );
}
