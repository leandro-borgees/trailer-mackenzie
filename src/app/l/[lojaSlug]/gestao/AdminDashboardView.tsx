"use client";

import { useState } from "react";
import Link from "next/link";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { AdminNav } from "@/components/ui/AdminNav";
import { AdminLogoutButton } from "@/components/ui/AdminLogoutButton";
import { Toggle } from "@/components/ui/Toggle";
import { VendasChart } from "@/components/ui/VendasChart";
import { useLoja } from "@/lib/loja/loja-context";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { DashboardStats, PeriodoFiltro } from "@/lib/data/dashboard";

const periodos: { id: PeriodoFiltro; label: string; comparacao: string }[] = [
  { id: "hoje", label: "Hoje", comparacao: "vs. ontem" },
  { id: "7dias", label: "7 dias", comparacao: "vs. 7 dias anteriores" },
  { id: "30dias", label: "30 dias", comparacao: "vs. 30 dias anteriores" },
];

export function AdminDashboardView({
  nomeLoja,
  aberto,
  onToggleAberto,
  stats,
}: {
  nomeLoja: string;
  aberto: boolean;
  onToggleAberto: () => void;
  stats: DashboardStats;
}) {
  const [periodo, setPeriodo] = useState<PeriodoFiltro>("hoje");
  const { href } = useLoja();
  const { atual, anterior } = stats.periodos[periodo];
  const comparacao = periodos.find((p) => p.id === periodo)!.comparacao;
  const { pedidosEmAberto } = stats;

  return (
    <PhoneShell>
      <div className="pb-24">
        <div className="flex items-start justify-between px-5 pt-5.5 pb-1.5">
          <div>
            <h1 className="font-display text-2xl font-bold">Dashboard</h1>
            <p className="mt-0.5 text-sm text-ink-soft">{nomeLoja}</p>
          </div>
          <AdminLogoutButton />
        </div>

        {pedidosEmAberto.quantidade > 0 && (
          <Link
            href={href("/gestao/pedidos")}
            className="mx-5 mt-4 block rounded-2xl bg-amber-tint px-4.5 py-3.5 text-amber shadow-[0_6px_18px_-6px_rgba(185,130,26,.35)] transition-transform active:scale-[0.99]"
          >
            <div className="flex items-center justify-between">
              <span className="text-[0.9rem] font-extrabold">
                {pedidosEmAberto.quantidade} pedido{pedidosEmAberto.quantidade > 1 ? "s" : ""} aguardando agora
              </span>
              <span className="text-[0.8rem] font-bold underline">Ver</span>
            </div>
            <div className="mt-1 text-[0.78rem] font-semibold">
              {formatMoney(pedidosEmAberto.valorTotal)} no total
              {pedidosEmAberto.maisAntigoMinutos !== null && (
                <> · o mais antigo espera há {formatMinutos(pedidosEmAberto.maisAntigoMinutos)}</>
              )}
            </div>
          </Link>
        )}

        <div className="cartao-suave mx-5 mt-4.5 flex items-center justify-between rounded-2xl px-4.5 py-4">
          <div>
            <strong className="block text-[0.95rem]">{aberto ? "Loja aberta" : "Loja fechada"}</strong>
            <span className="mt-0.5 block text-[0.78rem] text-ink-soft">
              {aberto ? "Recebendo pedidos agora" : "Não está recebendo pedidos"}
            </span>
          </div>
          <Toggle on={aberto} onToggle={onToggleAberto} label="Loja aberta ou fechada" />
        </div>

        <div className="mx-5 mt-6.5 mb-3.5 flex items-center justify-between">
          <h2 className="font-display text-[1.1rem] font-bold">Métricas</h2>
          <div className="flex gap-1.5 rounded-full bg-[#F1E9DF] p-1">
            {periodos.map((p) => (
              <button
                key={p.id}
                onClick={() => setPeriodo(p.id)}
                className={cn(
                  "rounded-full px-2.5 py-1 text-[0.72rem] font-bold",
                  periodo === p.id ? "bg-dark text-white" : "text-ink-soft",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="cartao-suave mx-5 rounded-2xl px-4.5 py-4">
          <div className="text-[0.78rem] font-bold text-ink-soft">Faturamento</div>
          <div className="mt-1 text-[2rem] font-extrabold tracking-tight">{formatMoney(atual.faturamento)}</div>
          <div className="mt-1 text-[0.76rem] font-bold">
            <DeltaMoney atual={atual.faturamento} anterior={anterior.faturamento} comparacao={comparacao} />
          </div>
        </div>

        <div className="mx-5 mt-3 grid grid-cols-2 gap-3">
          <Card
            label="Pedidos"
            valor={atual.pedidos === 0 ? "Nenhum pedido ainda" : String(atual.pedidos)}
            valorPequeno={atual.pedidos === 0}
            delta={<DeltaPedidos atual={atual.pedidos} anterior={anterior.pedidos} comparacao={comparacao} />}
          />
          <Card label="Ticket médio" valor={formatMoney(atual.ticketMedio)} />
        </div>
        <div className="mx-5 mt-3">
          <Card label="Mais vendido" valor={atual.produtoMaisVendido ?? "Nenhuma venda"} pequeno />
        </div>

        <div className="mx-5 mt-6">
          <VendasChart dados={stats.vendas7Dias} />
        </div>
      </div>
      <AdminNav />
    </PhoneShell>
  );
}

function formatMinutos(min: number): string {
  if (min < 1) return "menos de 1 min";
  if (min < 60) return `${min} min`;
  const horas = Math.floor(min / 60);
  const resto = min % 60;
  return resto > 0 ? `${horas}h${resto}min` : `${horas}h`;
}

function DeltaPedidos({ atual, anterior, comparacao }: { atual: number; anterior: number; comparacao: string }) {
  const delta = atual - anterior;
  if (delta === 0) return <span className="text-ink-soft">sem mudança {comparacao}</span>;
  const positivo = delta > 0;
  return (
    <span className={positivo ? "text-green" : "text-red"}>
      {positivo ? "+" : ""}
      {delta} {comparacao}
    </span>
  );
}

function DeltaMoney({ atual, anterior, comparacao }: { atual: number; anterior: number; comparacao: string }) {
  const delta = atual - anterior;
  if (Math.abs(delta) < 0.01) return <span className="text-ink-soft">sem mudança {comparacao}</span>;
  const positivo = delta > 0;
  return (
    <span className={positivo ? "text-green" : "text-red"}>
      {positivo ? "+" : "-"}
      {formatMoney(Math.abs(delta))} {comparacao}
    </span>
  );
}

function Card({
  label,
  valor,
  pequeno = false,
  valorPequeno = false,
  delta,
}: {
  label: string;
  valor: string;
  pequeno?: boolean;
  valorPequeno?: boolean;
  delta?: React.ReactNode;
}) {
  return (
    <div className="cartao-suave rounded-2xl px-4 py-4">
      <div className="text-[0.76rem] font-bold text-ink-soft">{label}</div>
      <div
        className={
          pequeno || valorPequeno ? "mt-1 text-[0.92rem] font-extrabold" : "mt-1 text-[1.4rem] font-extrabold tracking-tight"
        }
      >
        {valor}
      </div>
      {delta && <div className="mt-1 text-[0.68rem] font-bold">{delta}</div>}
    </div>
  );
}
