"use client";

import { useMemo } from "react";
import { useParams } from "next/navigation";
import { Banknote, CreditCard, ReceiptText, TrendingUp } from "lucide-react";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { EmptyState, KpiCard, PageHeader, Panel, PanelHeader, StatusBadge } from "@/components/admin/mesaviva/shared";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { formatDataHora, formatMoney } from "@/lib/format";
import type { Transacao } from "@/lib/data/financas-admin";

const metodoLabel: Record<string, string> = { pix: "Pix", debito: "Débito", credito: "Crédito" };
const statusLabel: Record<string, string> = { recebido: "Aprovada", em_preparo: "Aprovada", finalizado: "Aprovada", cancelado: "Cancelada" };
const paymentColor: Record<string, string> = { Pix: "var(--admin-primary)", Crédito: "var(--admin-info)", Débito: "var(--admin-success)", Outro: "var(--admin-warning)" };

export function FinancasView({ nomeLoja, transacoes }: { nomeLoja: string; transacoes: Transacao[] }) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();

  const faturamento = transacoes.reduce((s, t) => s + t.valor, 0);
  const receitaLiquida = transacoes.reduce((s, t) => s + t.valor_liquido, 0);
  const ticketMedio = transacoes.length > 0 ? faturamento / transacoes.length : 0;

  const evolucao = useMemo(() => {
    const dias: { dia: string; v: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const data = new Date();
      data.setDate(data.getDate() - i);
      const chave = data.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
      const total = transacoes
        .filter((t) => new Date(t.criado_em).toDateString() === data.toDateString())
        .reduce((s, t) => s + t.valor, 0);
      dias.push({ dia: chave, v: total });
    }
    return dias;
  }, [transacoes]);

  const formasPagamento = useMemo(() => {
    const grupos = new Map<string, number>();
    for (const t of transacoes) {
      const label = t.metodo ? (metodoLabel[t.metodo] ?? "Outro") : "Outro";
      grupos.set(label, (grupos.get(label) ?? 0) + 1);
    }
    const total = transacoes.length || 1;
    return [...grupos.entries()].map(([name, count]) => ({ name, value: Math.round((count / total) * 100), color: paymentColor[name] ?? paymentColor.Outro }));
  }, [transacoes]);

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader title="Finanças" description="Acompanhe faturamento, recebíveis e formas de pagamento." />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="Faturamento" value={formatMoney(faturamento)} caption="pedidos pagos" icon={<Banknote />} />
          <KpiCard label="Receita líquida" value={formatMoney(receitaLiquida)} caption="após taxa de gateway" icon={<TrendingUp />} />
          <KpiCard label="Pedidos" value={String(transacoes.length)} caption="confirmados" icon={<ReceiptText />} />
          <KpiCard label="Ticket médio" value={formatMoney(ticketMedio)} caption="por pedido" icon={<CreditCard />} />
        </div>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(300px,0.8fr)]">
          <Panel>
            <PanelHeader title="Evolução do faturamento" description="Vendas aprovadas por dia (últimos 7 dias)" />
            <div className="h-72 p-5">
              <ResponsiveContainer>
                <AreaChart data={evolucao} margin={{ left: -20, right: 5 }}>
                  <defs>
                    <linearGradient id="financeFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--admin-primary)" stopOpacity={0.16} />
                      <stop offset="100%" stopColor="var(--admin-primary)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--admin-border)" />
                  <XAxis dataKey="dia" tickLine={false} axisLine={false} fontSize={12} />
                  <YAxis tickLine={false} axisLine={false} />
                  <Tooltip formatter={(v) => [formatMoney(Number(v)), ""]} contentStyle={{ borderRadius: 6, border: "1px solid var(--admin-border)" }} />
                  <Area dataKey="v" stroke="var(--admin-primary)" fill="url(#financeFill)" strokeWidth={2.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Panel>
          <Panel>
            <PanelHeader title="Formas de pagamento" description="Distribuição dos pedidos" />
            {formasPagamento.length === 0 ? (
              <EmptyState title="Sem transações ainda" description="Assim que pedidos forem pagos, a distribuição aparece aqui." />
            ) : (
              <>
                <div className="h-56 p-4">
                  <ResponsiveContainer>
                    <PieChart>
                      <Pie data={formasPagamento} dataKey="value" innerRadius={56} outerRadius={82} paddingAngle={3}>
                        {formasPagamento.map((p) => (
                          <Cell key={p.name} fill={p.color} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="grid grid-cols-2 gap-3 px-5 pb-5">
                  {formasPagamento.map((p) => (
                    <div key={p.name} className="rounded-md bg-admin-muted p-3">
                      <span className="flex items-center gap-2 text-xs text-admin-muted-foreground">
                        <span className="size-2 rounded-full" style={{ background: p.color }} />
                        {p.name}
                      </span>
                      <p className="mt-1 font-bold">{p.value}%</p>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Panel>
        </div>

        <Panel>
          <PanelHeader title="Transações" description="Preparado para conectar um sistema de pagamentos próprio futuramente" />
          {transacoes.length === 0 ? (
            <EmptyState title="Nenhuma transação ainda" description="Assim que um pedido for pago, ele aparece aqui." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Data</TableHead>
                  <TableHead>Valor</TableHead>
                  <TableHead>Taxa</TableHead>
                  <TableHead>Valor líquido</TableHead>
                  <TableHead>Método</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transacoes.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell className="pl-5 text-admin-muted-foreground">{formatDataHora(t.criado_em)}</TableCell>
                    <TableCell className="font-semibold">{formatMoney(t.valor)}</TableCell>
                    <TableCell>{t.taxa_gateway > 0 ? formatMoney(t.taxa_gateway) : "—"}</TableCell>
                    <TableCell className="font-semibold">{formatMoney(t.valor_liquido)}</TableCell>
                    <TableCell>{t.metodo ? (metodoLabel[t.metodo] ?? t.metodo) : t.gateway}</TableCell>
                    <TableCell>
                      <StatusBadge status={statusLabel[t.status] ?? t.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}
