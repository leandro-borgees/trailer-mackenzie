"use client";

// Peças compartilhadas entre "Pedidos Novos" e "Pedidos Históricos".
import { AlertTriangle, CalendarClock, Timer, UserRound, Wallet } from "lucide-react";
import { formatDataHora, formatHora, formatMoney, formatNomeItemPedido } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { PedidoAdmin, StatusPedido } from "@/lib/types";

export const statusLabel: Record<StatusPedido, string> = {
  aguardando_pagamento: "Aguardando pagamento",
  recebido: "Recebido",
  em_preparo: "Em preparo",
  finalizado: "Aguardando retirada",
  retirado: "Retirado",
  cancelado: "Cancelado",
};

export const metodoLabel: Record<string, string> = {
  pix: "Pix",
  debito: "Débito",
  credito: "Crédito",
};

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
            : "Retirada no balcão"}
        </span>
      </div>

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
          {statusLabel[pedido.status]}
        </div>
        <div className="divide-y divide-admin-border">
          {pedido.itens.map((i) => (
            <div key={i.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-3 px-4 py-3">
              <b>{i.quantidade}×</b>
              <div className="min-w-0">
                <p className="font-semibold">{formatNomeItemPedido(i.nome_produto_no_momento, i.tamanho_nome)}</p>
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
          <div className="flex items-center gap-2 text-sm text-admin-muted-foreground">
            <Wallet className="size-4" />
            {pedido.pagamento_metodo ? metodoLabel[pedido.pagamento_metodo] : pedido.pagamento_gateway}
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
