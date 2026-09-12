"use client";

import { PhoneShell } from "@/components/ui/PhoneShell";
import { AdminNav } from "@/components/ui/AdminNav";
import { Toggle } from "@/components/ui/Toggle";
import { formatMoney } from "@/lib/format";
import type { DashboardStats } from "@/lib/data/dashboard";

export function AdminDashboardView({
  aberto,
  onToggleAberto,
  stats,
}: {
  aberto: boolean;
  onToggleAberto: () => void;
  stats: DashboardStats;
}) {
  return (
    <PhoneShell>
      <div className="pb-24">
        <div className="px-5 pt-5.5 pb-1.5">
          <h1 className="font-display text-2xl font-bold">Dashboard</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Trailer do Erivan · Vila Mackenzie</p>
        </div>

        <div className="mx-5 mt-4.5 flex items-center justify-between rounded-2xl border-[1.5px] border-line px-4.5 py-4">
          <div>
            <strong className="block text-[0.95rem]">{aberto ? "Loja aberta" : "Loja fechada"}</strong>
            <span className="mt-0.5 block text-[0.78rem] text-ink-soft">
              {aberto ? "Recebendo pedidos agora" : "Não está recebendo pedidos"}
            </span>
          </div>
          <Toggle on={aberto} onToggle={onToggleAberto} label="Loja aberta ou fechada" />
        </div>

        <h2 className="mx-5 mt-6.5 mb-3.5 font-display text-[1.1rem] font-bold">Hoje</h2>
        <div className="mx-5 grid grid-cols-2 gap-3">
          <Card label="Pedidos" valor={String(stats.pedidosHoje)} />
          <Card label="Faturamento" valor={formatMoney(stats.faturamentoHoje)} />
          <Card label="Ticket médio" valor={formatMoney(stats.ticketMedioHoje)} />
          <Card label="Mais vendido" valor={stats.produtoMaisVendidoHoje ?? "—"} pequeno />
        </div>
      </div>
      <AdminNav />
    </PhoneShell>
  );
}

function Card({ label, valor, pequeno = false }: { label: string; valor: string; pequeno?: boolean }) {
  return (
    <div className="rounded-2xl border-[1.5px] border-line px-4 py-4">
      <div className="text-[0.76rem] font-bold text-ink-soft">{label}</div>
      <div className={pequeno ? "mt-1 text-[0.92rem] font-extrabold" : "mt-1 text-[1.3rem] font-extrabold"}>
        {valor}
      </div>
    </div>
  );
}
