import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { Progresso } from "@/lib/fidelidade/progresso";

export function CartaoFidelidade({ progresso: p, className }: { progresso: Progresso; className?: string }) {
  const feitos = p.faltam == null ? 0 : Math.max(0, p.pedidos - p.faltam);
  return (
    <section aria-label="Fidelidade" className={cn("rounded-mv border border-line bg-card px-4 py-3", className)}>
      <p className="text-[0.9rem] font-extrabold">
        {p.faltam == null
          ? `Faça ${p.pedidos} pedidos em ${p.dias} dias e ganhe um cupom de ${formatMoney(p.valor)}`
          : `${p.faltam === 1 ? "Falta 1 pedido" : `Faltam ${p.faltam} pedidos`} para ganhar ${formatMoney(p.valor)}`}
      </p>
      {p.faltam != null && (
        <>
          <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-bege">
            <div className="h-full rounded-full bg-loja" style={{ width: `${(feitos / p.pedidos) * 100}%` }} />
          </div>
          <p className="mt-1 text-[0.78rem] text-ink-soft tabular-nums">
            {feitos} de {p.pedidos} · contam pedidos pelo site concluídos nos últimos {p.dias} dias
          </p>
        </>
      )}
    </section>
  );
}
