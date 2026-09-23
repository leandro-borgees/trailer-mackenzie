"use client";

// Visual novo (portado do protótipo Lovable "MesaViva", ver CLAUDE.md) —
// substitui o antigo layout em PhoneShell. Props inalteradas: continua
// recebendo dado real via AdminDashboardSupabase, ou mock via
// AdminDashboardMock, sem precisar mexer nesses dois wrappers.
import { useParams } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { Banknote, ChevronRight, Hand, ReceiptText, ShoppingBag } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { KpiCard, PageHeader, Panel, PanelHeader, Segmented } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { formatMoney } from "@/lib/format";
import type { DashboardStats, PeriodoFiltro } from "@/lib/data/dashboard";

const periodos: { id: PeriodoFiltro; label: string; segmentado: string }[] = [
  { id: "hoje", label: "Hoje", segmentado: "Hoje" },
  { id: "7dias", label: "7 dias", segmentado: "Últimos 7 dias" },
  { id: "30dias", label: "30 dias", segmentado: "Últimos 30 dias" },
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
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [periodo, setPeriodo] = useState<PeriodoFiltro>("hoje");
  const { atual } = stats.periodos[periodo];
  const segmentoAtual = periodos.find((p) => p.id === periodo)!.segmentado;

  const change = (atualN: number, anteriorN: number) => {
    if (anteriorN === 0) return atualN > 0 ? "+100%" : undefined;
    const pct = ((atualN - anteriorN) / anteriorN) * 100;
    return `${pct >= 0 ? "+" : ""}${pct.toFixed(1).replace(".", ",")}%`;
  };
  const { anterior } = stats.periodos[periodo];

  const vendasChart = stats.vendas7Dias.map((v) => ({ dia: v.dia, total: v.total }));

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja} aberto={aberto} onToggleAberto={onToggleAberto}>
      <div className="space-y-6">
        <PageHeader
          title={`Olá, ${nomeLoja}!`}
          titleIcon={<Hand className="size-6 text-admin-warning" />}
          description="Aqui está o resumo do food truck no período selecionado."
          action={
            <Segmented
              items={periodos.map((p) => p.segmentado)}
              value={segmentoAtual}
              onChange={(v) => setPeriodo(periodos.find((p) => p.segmentado === v)!.id)}
            />
          }
        />

        {stats.pedidosEmAberto.quantidade > 0 && (
          <Link
            href={`/l/${lojaSlug}/gestao/pedidos`}
            className="block rounded-lg bg-admin-warning-soft px-4 py-3.5 text-admin-warning-foreground transition-opacity hover:opacity-90"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold">
                {stats.pedidosEmAberto.quantidade} pedido{stats.pedidosEmAberto.quantidade > 1 ? "s" : ""} aguardando agora
              </span>
              <span className="text-xs font-bold underline">Ver pedidos</span>
            </div>
            <div className="mt-1 text-xs font-semibold">
              {formatMoney(stats.pedidosEmAberto.valorTotal)} no total
              {stats.pedidosEmAberto.maisAntigoMinutos !== null && (
                <> · o mais antigo espera há {formatMinutos(stats.pedidosEmAberto.maisAntigoMinutos)}</>
              )}
            </div>
          </Link>
        )}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Pedidos no período"
            value={String(atual.pedidos)}
            change={change(atual.pedidos, anterior.pedidos)}
            caption="vs. período anterior"
            icon={<ShoppingBag />}
          />
          <KpiCard
            label="Receita no período"
            value={formatMoney(atual.faturamento)}
            change={change(atual.faturamento, anterior.faturamento)}
            caption="vs. período anterior"
            icon={<Banknote />}
          />
          <KpiCard label="Ticket médio" value={formatMoney(atual.ticketMedio)} caption="no período" icon={<ReceiptText />} />
          <KpiCard label="Mais vendido" value={atual.produtoMaisVendido ?? "Nenhuma venda"} caption="no período" icon={<ShoppingBag />} />
        </div>

        <Panel>
          <PanelHeader title="Vendas nos últimos 7 dias" description="Faturamento diário (só pedidos pagos)" />
          <div className="h-72 p-4 sm:p-5">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={vendasChart} margin={{ top: 10, right: 5, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--admin-primary)" stopOpacity={0.18} />
                    <stop offset="100%" stopColor="var(--admin-primary)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--admin-border)" strokeDasharray="3 3" />
                <XAxis dataKey="dia" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis tickLine={false} axisLine={false} fontSize={11} />
                <Tooltip formatter={(v) => [formatMoney(Number(v)), ""]} contentStyle={{ borderRadius: 6, border: "1px solid var(--admin-border)", boxShadow: "none" }} />
                <Area type="monotone" dataKey="total" stroke="var(--admin-primary)" fill="url(#salesFill)" strokeWidth={2.5} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title="Pedidos"
            description="Acompanhe e avance o status dos pedidos em aberto"
            action={
              <Button variant="ghost" size="sm" asChild>
                <Link href={`/l/${lojaSlug}/gestao/pedidos`}>
                  Ver todos <ChevronRight />
                </Link>
              </Button>
            }
          />
          <div className="p-5 text-sm text-admin-muted-foreground">
            {stats.pedidosEmAberto.quantidade > 0
              ? `${stats.pedidosEmAberto.quantidade} pedido(s) aguardando preparo ou retirada.`
              : "Nenhum pedido em aberto agora."}
          </div>
        </Panel>
      </div>
    </AppShell>
  );
}

function formatMinutos(min: number): string {
  if (min < 1) return "menos de 1 min";
  if (min < 60) return `${min} min`;
  const horas = Math.floor(min / 60);
  const resto = min % 60;
  return resto > 0 ? `${horas}h${resto}min` : `${horas}h`;
}
