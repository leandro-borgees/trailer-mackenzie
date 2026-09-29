"use client";

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Ban, Banknote, Download, PercentCircle, ReceiptText, Wallet } from "lucide-react";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { EmptyState, KpiCard, PageHeader, Panel, PanelHeader, Segmented, StatusBadge } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { addDias, dataSP, inicioDoDiaSPemUTC } from "@/lib/fuso";
import { formatDataHora, formatMoney } from "@/lib/format";
import type { Transacao } from "@/lib/data/financas-admin";

const MESES_ABREV = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const metodoLabel: Record<string, string> = { pix: "Pix", debito: "Débito", credito: "Crédito" };
const statusLabel: Record<string, string> = { recebido: "Aprovada", em_preparo: "Aprovada", finalizado: "Aprovada", cancelado: "Cancelada" };
const paymentColor: Record<string, string> = { Pix: "var(--admin-primary)", Crédito: "var(--admin-info)", Débito: "var(--admin-success)", Outro: "var(--admin-warning)" };

type Periodo = "Hoje" | "7 dias" | "30 dias" | "Este mês" | "Tudo";
const periodos: Periodo[] = ["Hoje", "7 dias", "30 dias", "Este mês", "Tudo"];
const POR_PAGINA = 20;

/** Intervalo [inicio, fim) do período e do período anterior de mesmo tamanho. */
function faixas(periodo: Periodo, agora: Date) {
  const hoje = dataSP(agora);
  const inicioHoje = inicioDoDiaSPemUTC(hoje);
  const fim = addDias(inicioHoje, 1);
  if (periodo === "Tudo") return { inicio: new Date(0), fim, anteriorInicio: null as Date | null, anteriorFim: null as Date | null };
  const inicio =
    periodo === "Hoje"
      ? inicioHoje
      : periodo === "7 dias"
        ? addDias(inicioHoje, -6)
        : periodo === "30 dias"
          ? addDias(inicioHoje, -29)
          : inicioDoDiaSPemUTC(`${hoje.slice(0, 8)}01`);
  const tamanho = fim.getTime() - inicio.getTime();
  return { inicio, fim, anteriorInicio: new Date(inicio.getTime() - tamanho), anteriorFim: inicio };
}

const variacao = (atual: number, anterior: number) => {
  if (anterior === 0) return atual > 0 ? "+100%" : undefined;
  const pct = ((atual - anterior) / anterior) * 100;
  return `${pct >= 0 ? "+" : ""}${pct.toFixed(1).replace(".", ",")}%`;
};

export function FinancasView({ nomeLoja, transacoes }: { nomeLoja: string; transacoes: Transacao[] }) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [periodo, setPeriodo] = useState<Periodo>("30 dias");
  const [visiveis, setVisiveis] = useState(POR_PAGINA);
  const [agora] = useState(() => new Date());

  const { noPeriodo, doAnterior } = useMemo(() => {
    const f = faixas(periodo, agora);
    const dentro = (t: Transacao, a: Date, b: Date) => {
      const d = new Date(t.criado_em);
      return d >= a && d < b;
    };
    return {
      noPeriodo: transacoes.filter((t) => dentro(t, f.inicio, f.fim)),
      doAnterior: f.anteriorInicio && f.anteriorFim ? transacoes.filter((t) => dentro(t, f.anteriorInicio!, f.anteriorFim!)) : null,
    };
  }, [transacoes, periodo, agora]);

  // faturamento só conta pedido aprovado; cancelado aparece à parte
  const aprovadas = useMemo(() => noPeriodo.filter((t) => t.status !== "cancelado"), [noPeriodo]);
  const canceladas = useMemo(() => noPeriodo.filter((t) => t.status === "cancelado"), [noPeriodo]);
  const somar = (lista: Transacao[], campo: "valor" | "valor_liquido" | "taxa_gateway") => lista.reduce((s, t) => s + t[campo], 0);
  const faturamento = somar(aprovadas, "valor");
  const receitaLiquida = somar(aprovadas, "valor_liquido");
  const taxas = somar(aprovadas, "taxa_gateway");
  const ticketMedio = aprovadas.length > 0 ? faturamento / aprovadas.length : 0;
  const anteriorAprovadas = doAnterior?.filter((t) => t.status !== "cancelado") ?? null;
  const faturamentoAnterior = anteriorAprovadas ? somar(anteriorAprovadas, "valor") : null;
  const ticketMedioAnterior =
    anteriorAprovadas && anteriorAprovadas.length > 0 ? somar(anteriorAprovadas, "valor") / anteriorAprovadas.length : null;

  const [visao, setVisao] = useState<"Por dia" | "Por mês">("Por dia");

  // por dia: dentro do período escolhido acima (com dias vazios preenchidos).
  // por mês: agrupa todas as vendas aprovadas do período por mês (não só o
  // período em si), pra dar visão de tendência mesmo com filtro curto.
  const evolucaoDiaria = useMemo(() => {
    const porDia = new Map<string, { valor: number; pedidos: number }>();
    aprovadas.forEach((t) => {
      const dia = dataSP(new Date(t.criado_em));
      const atual = porDia.get(dia) ?? { valor: 0, pedidos: 0 };
      porDia.set(dia, { valor: atual.valor + t.valor, pedidos: atual.pedidos + 1 });
    });
    let dias: string[];
    if (periodo === "Tudo") {
      dias = [...porDia.keys()].sort();
    } else {
      const f = faixas(periodo, agora);
      dias = [];
      for (let d = f.inicio; d < f.fim; d = addDias(d, 1)) dias.push(dataSP(d));
    }
    return dias.map((d) => {
      const info = porDia.get(d);
      const ticket = info && info.pedidos > 0 ? info.valor / info.pedidos : 0;
      return { label: `${d.slice(8)}/${d.slice(5, 7)}`, valor: info?.valor ?? 0, ticket };
    });
  }, [aprovadas, periodo, agora]);

  const evolucaoMensal = useMemo(() => {
    const porMes = new Map<string, { valor: number; pedidos: number }>();
    aprovadas.forEach((t) => {
      const mes = dataSP(new Date(t.criado_em)).slice(0, 7);
      const atual = porMes.get(mes) ?? { valor: 0, pedidos: 0 };
      porMes.set(mes, { valor: atual.valor + t.valor, pedidos: atual.pedidos + 1 });
    });
    const meses = [...porMes.keys()].sort();
    return meses.map((m) => {
      const info = porMes.get(m)!;
      const [ano, mes] = m.split("-");
      return { label: `${MESES_ABREV[Number(mes) - 1]}/${ano.slice(2)}`, valor: info.valor, ticket: info.valor / info.pedidos };
    });
  }, [aprovadas]);

  const evolucao = visao === "Por dia" ? evolucaoDiaria : evolucaoMensal;

  const formasPagamento = useMemo(() => {
    const grupos = new Map<string, { count: number; valor: number }>();
    for (const t of aprovadas) {
      const label = t.metodo ? (metodoLabel[t.metodo] ?? "Outro") : "Outro";
      const g = grupos.get(label) ?? { count: 0, valor: 0 };
      grupos.set(label, { count: g.count + 1, valor: g.valor + t.valor });
    }
    const total = aprovadas.length || 1;
    return [...grupos.entries()].map(([name, g]) => ({
      name,
      value: Math.round((g.count / total) * 100),
      valor: g.valor,
      color: paymentColor[name] ?? paymentColor.Outro,
    }));
  }, [aprovadas]);

  function exportarCsv() {
    const linhas = [
      ["Data", "Valor", "Taxa", "Valor líquido", "Método", "Status"],
      ...noPeriodo.map((t) => [
        formatDataHora(t.criado_em),
        t.valor.toFixed(2).replace(".", ","),
        t.taxa_gateway.toFixed(2).replace(".", ","),
        t.valor_liquido.toFixed(2).replace(".", ","),
        t.metodo ? (metodoLabel[t.metodo] ?? t.metodo) : t.gateway,
        statusLabel[t.status] ?? t.status,
      ]),
    ];
    const csv = linhas.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `receita-${dataSP(new Date())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader
          title="Receita"
          description="Visão completa da receita, recebíveis e formas de pagamento."
          action={<Segmented items={periodos} value={periodo} onChange={(v) => { setPeriodo(v as Periodo); setVisiveis(POR_PAGINA); }} />}
        />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <KpiCard
            label="Vendas brutas"
            value={formatMoney(faturamento)}
            change={faturamentoAnterior === null ? undefined : variacao(faturamento, faturamentoAnterior)}
            caption={faturamentoAnterior === null ? "pedidos aprovados" : "vs. período anterior"}
            icon={<Banknote />}
          />
          <KpiCard
            label="Cancelamentos"
            value={canceladas.length ? `- ${formatMoney(somar(canceladas, "valor"))}` : formatMoney(0)}
            caption={canceladas.length ? `${canceladas.length} pedido${canceladas.length === 1 ? "" : "s"} cancelado${canceladas.length === 1 ? "" : "s"}` : "nenhum no período"}
            icon={<Ban />}
          />
          <KpiCard
            label="Taxas do gateway"
            value={taxas > 0 ? `- ${formatMoney(taxas)}` : formatMoney(0)}
            caption={taxas > 0 ? "descontadas do valor líquido" : "ainda não informadas"}
            icon={<PercentCircle />}
          />
          <KpiCard label="Valor líquido a receber" value={formatMoney(receitaLiquida)} caption="vendas − cancelamentos − taxas" icon={<Wallet />} highlight />
          <KpiCard
            label="Ticket médio"
            value={formatMoney(ticketMedio)}
            change={ticketMedioAnterior === null ? undefined : variacao(ticketMedio, ticketMedioAnterior)}
            caption={ticketMedioAnterior === null ? "por pedido" : "vs. período anterior"}
            icon={<ReceiptText />}
          />
        </div>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(300px,0.8fr)]">
          <Panel>
            <PanelHeader
              title="Evolução das vendas"
              description={visao === "Por dia" ? `Vendas aprovadas por dia (${periodo.toLowerCase()})` : "Vendas aprovadas por mês"}
              action={<Segmented items={["Por dia", "Por mês"]} value={visao} onChange={(v) => setVisao(v as "Por dia" | "Por mês")} />}
            />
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
                  <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} minTickGap={20} />
                  <YAxis tickLine={false} axisLine={false} />
                  <Tooltip formatter={(v) => [formatMoney(Number(v)), ""]} contentStyle={{ borderRadius: 6, border: "1px solid var(--admin-border)" }} />
                  <Area dataKey="valor" stroke="var(--admin-primary)" fill="url(#financeFill)" strokeWidth={2.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Panel>
          <Panel>
            <PanelHeader title="Formas de pagamento" description="Distribuição dos pedidos e valor recebido" />
            {formasPagamento.length === 0 ? (
              <EmptyState title="Sem transações no período" description="Assim que pedidos forem pagos, a distribuição aparece aqui." />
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
                      <p className="text-xs text-admin-muted-foreground">{formatMoney(p.valor)}</p>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Panel>
        </div>

        <Panel>
          <PanelHeader
            title="Ticket médio"
            description={visao === "Por dia" ? "Valor médio por pedido, dia a dia — cai quando os pedidos ficam menores, mesmo vendendo mais" : "Valor médio por pedido, mês a mês"}
          />
          {evolucao.every((d) => d.ticket === 0) ? (
            <EmptyState title="Sem pedidos aprovados no período" description="O ticket médio aparece assim que houver vendas." />
          ) : (
            <div className="h-56 p-5">
              <ResponsiveContainer>
                <AreaChart data={evolucao} margin={{ left: -20, right: 5 }}>
                  <defs>
                    <linearGradient id="ticketFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--admin-info)" stopOpacity={0.16} />
                      <stop offset="100%" stopColor="var(--admin-info)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--admin-border)" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} minTickGap={20} />
                  <YAxis tickLine={false} axisLine={false} />
                  <Tooltip formatter={(v) => [formatMoney(Number(v)), "ticket médio"]} contentStyle={{ borderRadius: 6, border: "1px solid var(--admin-border)" }} />
                  <Area dataKey="ticket" stroke="var(--admin-info)" fill="url(#ticketFill)" strokeWidth={2.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>

        <Panel>
          <PanelHeader
            title="Transações"
            description={`${noPeriodo.length} no período`}
            action={
              noPeriodo.length > 0 ? (
                <Button variant="outline" size="sm" onClick={exportarCsv}>
                  <Download /> Exportar CSV
                </Button>
              ) : undefined
            }
          />
          {noPeriodo.length === 0 ? (
            <EmptyState title="Nenhuma transação no período" description="Assim que um pedido for pago, ele aparece aqui." />
          ) : (
            <>
              <div className="overflow-x-auto">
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
                    {noPeriodo.slice(0, visiveis).map((t) => (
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
              </div>
              {visiveis < noPeriodo.length && (
                <div className="border-t border-admin-border p-4 text-center">
                  <Button variant="outline" onClick={() => setVisiveis((v) => v + POR_PAGINA)}>
                    Ver mais ({noPeriodo.length - visiveis} restantes)
                  </Button>
                </div>
              )}
            </>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}
