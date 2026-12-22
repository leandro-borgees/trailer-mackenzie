"use client";

import Link from "next/link";
import { LojaShell } from "@/components/ui/LojaShell";
import { TopBackButton } from "@/components/ui/TopBackButton";
import { BottomNav } from "@/components/ui/BottomNav";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { IconCart } from "@/components/icons";
import { useLoja } from "@/lib/loja/loja-context";
import { formatMoney, formatDataHora, formatNomeItemPedido } from "@/lib/format";
import type { PedidoComItens } from "@/lib/types";

export function MeusPedidosView({ pedidos, nomeLoja }: { pedidos: PedidoComItens[]; nomeLoja: string }) {
  const { href } = useLoja();
  return (
    <LojaShell>
      <div className="mx-auto max-w-[720px] pb-24 lg:pt-4">
        <div className="px-5 pt-4.5 pb-1">
          <TopBackButton href={href("/cardapio")} variant="inline" />
        </div>
        <div className="px-5 pt-3 pb-5">
          <h1 className="font-display text-2xl font-bold">Meus pedidos</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Histórico de pedidos em {nomeLoja}</p>
        </div>

        <div className="flex flex-col gap-3 px-5">
          {pedidos.length === 0 && (
            <div className="flex flex-col items-center gap-2.5 py-14 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#F1E9DF] text-ink-soft">
                <IconCart className="h-6 w-6" />
              </span>
              <p className="text-[0.95rem] font-extrabold text-dark">Você ainda não fez nenhum pedido</p>
              <p className="max-w-56 text-[0.82rem] text-ink-soft">
                Dá uma olhada no cardápio e escolhe algo gostoso pra pedir agora.
              </p>
              <Link
                href={href("/cardapio")}
                className="mt-1 rounded-full bg-orange px-4.5 py-2 text-[0.82rem] font-bold text-white no-underline active:bg-orange-deep"
              >
                Ver cardápio
              </Link>
            </div>
          )}
          {pedidos.map((p) => (
            <Link
              key={p.id}
              href={href(`/pedido/${p.id}`)}
              className="block rounded-xl border border-line bg-card px-4 py-4 text-inherit no-underline transition-transform active:scale-[0.985]"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[0.95rem] font-extrabold">Pedido #{p.id.slice(0, 8)}</div>
                  <div className="mt-0.5 text-[0.78rem] text-ink-soft">
                    {formatDataHora(p.criado_em)}
                  </div>
                </div>
                {p.status === "aguardando_pagamento" && (p as { estoque_pendente_em?: string | null }).estoque_pendente_em ? (
                  <span className="rounded-full bg-amber-tint px-2.5 py-1 text-[0.72rem] font-extrabold text-amber">Pagamento recebido</span>
                ) : (
                  <StatusBadge status={p.status} />
                )}
              </div>
              <div className="mt-2.5 text-[0.86rem] text-ink-soft">
                {p.itens
                  .map((i) => `${i.quantidade}x ${formatNomeItemPedido(i.nome_produto_no_momento, i.tamanho_nome)}`)
                  .join(", ")}
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-line pt-3"><span className="text-[1rem] font-extrabold">{formatMoney(p.valor_total)}</span><span className="text-[0.8rem] font-bold text-orange">Acompanhar ›</span></div>
            </Link>
          ))}
        </div>
      </div>
      <BottomNav />
    </LojaShell>
  );
}
