import Link from "next/link";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { TopBackButton } from "@/components/ui/TopBackButton";
import { BottomNav } from "@/components/ui/BottomNav";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney, formatDataHora } from "@/lib/format";
import type { PedidoComItens } from "@/lib/types";

export function MeusPedidosView({ pedidos }: { pedidos: PedidoComItens[] }) {
  return (
    <PhoneShell>
      <div className="pb-24">
        <div className="px-5 pt-4.5 pb-1">
          <TopBackButton href="/cardapio" variant="inline" />
        </div>
        <div className="px-5 pt-3 pb-5">
          <h1 className="font-display text-2xl font-bold">Meus pedidos</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Histórico de pedidos no Trailer do Erivan</p>
        </div>

        <div className="flex flex-col gap-3 px-5">
          {pedidos.length === 0 && (
            <p className="py-10 text-center text-sm text-ink-soft">
              Você ainda não fez nenhum pedido.
            </p>
          )}
          {pedidos.map((p) => (
            <Link
              key={p.id}
              href={`/pedido/${p.id}`}
              className="cartao-suave block rounded-2xl px-4 py-4 text-inherit no-underline transition-transform active:scale-[0.985]"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[0.95rem] font-extrabold">Pedido #{p.id}</div>
                  <div className="mt-0.5 text-[0.78rem] text-ink-soft">
                    {formatDataHora(p.criado_em)}
                  </div>
                </div>
                <StatusBadge status={p.status} />
              </div>
              <div className="mt-2.5 text-[0.86rem] text-ink-soft">
                {p.itens.map((i) => `${i.quantidade}x ${i.nome_produto_no_momento}`).join(", ")}
              </div>
              <div className="mt-2 text-[0.95rem] font-extrabold">{formatMoney(p.valor_total)}</div>
            </Link>
          ))}
        </div>
      </div>
      <BottomNav />
    </PhoneShell>
  );
}
