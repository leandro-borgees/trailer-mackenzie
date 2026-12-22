"use client";

// Peças compartilhadas entre "Pedidos Novos" e "Pedidos Históricos".
import { AlertTriangle, CalendarClock, MapPin, Timer, UserRound, Wallet } from "lucide-react";
import { formatDataHora, formatHora, formatMoney, formatNomeItemPedido } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { PedidoAdmin, StatusPedido } from "@/lib/types";
import { ehEntregaPropria, formatarEndereco, linkMapa, rotuloStatusPedido } from "@/lib/entrega/pedido";
import { textoCupom } from "@/lib/integracoes/cupom";
import { CustoEntregaCampo } from "./CustoEntregaCampo";
import { nomeOrigem } from "@/lib/integracoes/origens";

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
  "left-auto right-0 top-0 h-dvh max-h-none w-full max-w-xl translate-x-0 translate-y-0 content-start overflow-y-auto rounded-none p-5 sm:rounded-l-xl";

export const metodoLabel: Record<string, string> = {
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

/** Corpo do detalhe do pedido: chips de contato, itens e total. */
export function DetalhePedidoCorpo({
  pedido,
  totalPedidosDoCliente,
}: {
  pedido: PedidoAdmin;
  totalPedidosDoCliente?: number;
}) {
  const subtotal = pedido.itens.reduce((s, i) => s + i.preco_no_momento * i.quantidade, 0);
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
  const chip = "flex items-center gap-2 rounded-full border border-admin-border bg-admin-card px-4 py-2 text-sm font-semibold";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <span className={chip}>
          <CalendarClock className="size-4 text-admin-muted-foreground" />
          {formatDataHora(pedido.criado_em)}
        </span>
        <span className={chip}>
          <UserRound className="size-4 text-admin-muted-foreground" />
          {pedido.cliente_nome}
        </span>
        {pedido.cliente_celular && (
          <span className={chip}>
            {pedido.cliente_celular} ·{" "}
            <a
              href={linkWhats(pedido.cliente_celular)}
              target="_blank"
              rel="noreferrer"
              className="text-admin-primary underline"
            >
              Chamar no WhatsApp
            </a>
          </span>
        )}
        {totalPedidosDoCliente === 1 && <span className={chip}>Primeiro pedido na loja!</span>}
        <span className={chip}>
          <Timer className="size-4 text-admin-muted-foreground" />
          {pedido.status === "em_preparo" && pedido.pronto_estimado_em
            ? `Pronto às ${formatHora(pedido.pronto_estimado_em)}`
            : entregaPropria
              ? `Entrega${pedido.distancia_km != null ? ` · ${Number(pedido.distancia_km).toFixed(1).replace(".", ",")} km` : ""}`
              : externo && dados?.tipo === "entrega"
                ? `Entrega (${dados.entregue_por === "MERCHANT" && pedido.origem === "99food" ? "da loja, 99Food" : nomeOrigem(pedido.origem!)})`
                : "Retirada no balcão"}
        </span>
        {externo && dados?.agendado_para && (
          <span className={chip}>
            <CalendarClock className="size-4 text-admin-muted-foreground" />
            Agendado para {formatDataHora(dados.agendado_para)}
          </span>
        )}
      </div>

      {entregaPropria && pedido.loja_id && pedido.status !== "aguardando_pagamento" && <CustoEntregaCampo lojaId={pedido.loja_id} pedidoId={pedido.id} />}
      {enderecoPropria && (
        <div className="space-y-2 rounded-lg border border-admin-border px-4 py-3 text-sm">
          <p className="flex items-start gap-2 font-semibold">
            <MapPin className="mt-0.5 size-4 shrink-0 text-admin-muted-foreground" />
            {formatarEndereco(enderecoPropria)}
          </p>
          {enderecoPropria.referencia && <p className="pl-6 text-admin-muted-foreground">Referência: {enderecoPropria.referencia}</p>}
          <a href={linkMapa(enderecoPropria)} target="_blank" rel="noreferrer" className="inline-block pl-6 font-bold text-admin-primary underline">
            Abrir no mapa
          </a>
        </div>
      )}
      {externo && dados?.tipo === "entrega" && dados.endereco && (
        <p className="flex items-start gap-2 rounded-lg border border-admin-border px-4 py-3 text-sm">
          <MapPin className="mt-0.5 size-4 shrink-0 text-admin-muted-foreground" />
          {dados.endereco}
        </p>
      )}
      {externo && pedido.status === "cancelado" && (dados?.cancelamento?.origem || dados?.cancelamento?.motivo) && (
        <p className="flex items-start gap-2 rounded-lg bg-admin-destructive-soft px-4 py-3 text-sm text-admin-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            Cancelado{dados.cancelamento?.origem ? ` ${rotuloOrigemCancelamento(dados.cancelamento.origem)}` : ""}
            {dados.cancelamento?.motivo ? `: ${dados.cancelamento.motivo}` : ""}
          </span>
        </p>
      )}
      {externo && dados?.observacoes && (
        <p className="flex items-start gap-2 rounded-lg bg-admin-warning-soft px-4 py-3 text-sm text-admin-warning-foreground">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {dados.observacoes}
        </p>
      )}
      {externo && pedido.origem === "99food" && dados && (
        <div className="flex flex-wrap gap-2 text-sm">
          {pedido.origem_codigo && <span className={chip}>Pedido nº {pedido.origem_codigo}</span>}
          {dados.pedido_externo && <span className={chip}>ID 99Food: {dados.pedido_externo}</span>}
          {dados.localizador && <span className={chip}>Localizador: {dados.localizador}</span>}
          {dados.link_confirmacao && pedido.status !== "cancelado" && (
            <a href={dados.link_confirmacao} target="_blank" rel="noreferrer" className={cn(chip, "text-admin-primary underline")}>
              Confirmar entrega na 99
            </a>
          )}
          {dados.codigo_retirada && <span className={chip}>Código de retirada: {dados.codigo_retirada}</span>}
          {dados.talheres != null && <span className={chip}>{dados.talheres ? "Enviar talheres" : "Sem talheres"}</span>}
        </div>
      )}
      {externo && (dados?.codigo_coleta || dados?.documento) && (
        <div className="flex flex-wrap gap-2 text-sm">
          {dados.codigo_coleta && <span className={chip}>Código de coleta: {dados.codigo_coleta}</span>}
          {dados.documento && <span className={chip}>CPF/CNPJ na nota: {dados.documento}</span>}
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-admin-border">
        <div
          className={cn(
            "px-4 py-3 text-sm font-extrabold text-white",
            pedido.status === "cancelado" && "bg-admin-destructive",
            (pedido.status === "finalizado" || pedido.status === "retirado") && "bg-admin-primary text-admin-primary-foreground",
            (pedido.status === "em_preparo" || pedido.status === "recebido") && "bg-admin-info",
            pedido.status === "aguardando_pagamento" && "bg-admin-muted-foreground",
          )}
        >
          {externo && pedido.status === "retirado" ? "Concluído" : rotuloStatusPedido(pedido)}
        </div>
        <div className="divide-y divide-admin-border">
          {pedido.itens.map((i) => (
            <div key={i.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-3 px-4 py-3">
              <b>{i.quantidade}×</b>
              <div className="min-w-0">
                <p className="font-semibold">{formatNomeItemPedido(i.nome_produto_no_momento, i.tamanho_nome)}</p>
                {i.opcoes?.map((o, idx) => (
                  <p key={idx} className="text-xs text-admin-muted-foreground">
                    + {o.quantidade > 1 ? `${o.quantidade}x ` : ""}
                    {o.nome}
                  </p>
                ))}
                {i.observacoes && (
                  <p className="mt-1 flex items-start gap-1.5 text-xs text-admin-warning-foreground">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                    {i.observacoes}
                  </p>
                )}
              </div>
              <b className="text-sm">{formatMoney(i.preco_no_momento * i.quantidade)}</b>
            </div>
          ))}
        </div>
        <div className="space-y-2 border-t border-admin-border bg-admin-muted/50 px-4 py-3">
          <div className="flex justify-between text-sm text-admin-muted-foreground">
            <span>Subtotal</span>
            <span>{formatMoney(subtotal)}</span>
          </div>
          {(externo || entregaPropria) && taxaEntrega > 0 && (
            <div className="flex justify-between text-sm text-admin-muted-foreground">
              <span>Taxa de entrega</span>
              <span>{formatMoney(taxaEntrega)}</span>
            </div>
          )}
          {externo && taxaServico > 0 && (
            <div className="flex justify-between text-sm text-admin-muted-foreground">
              <span>Taxa de serviço</span>
              <span>{formatMoney(taxaServico)}</span>
            </div>
          )}
          {externo &&
            outrasTaxas
              .filter(([, v]) => v > 0)
              .map(([rotulo, v]) => (
                <div key={rotulo} className="flex justify-between text-sm text-admin-muted-foreground">
                  <span>{rotulo}</span>
                  <span>{formatMoney(v)}</span>
                </div>
              ))}
          {externo && dados?.cupom && <p className="text-sm font-semibold text-admin-foreground">{textoCupom(dados.cupom)}</p>}
          {Math.abs(ajuste) >= 0.01 && (
            <div className="flex justify-between text-sm text-admin-muted-foreground">
              <span>Descontos / ajustes</span>
              <span>{formatMoney(ajuste)}</span>
            </div>
          )}
          <div className="flex items-center gap-2 text-sm text-admin-muted-foreground">
            <Wallet className="size-4" />
            {externo
              ? (dados?.pagamento ?? `Pagamento pelo ${nomeOrigem(pedido.origem!)}`)
              : pedido.pagamento_metodo
                ? metodoLabel[pedido.pagamento_metodo]
                : pedido.pagamento_gateway}
          </div>
          <div className="flex justify-between border-t border-admin-border pt-2 text-lg font-extrabold">
            <span>Total</span>
            <span>{formatMoney(pedido.valor_total)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
