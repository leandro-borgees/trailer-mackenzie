"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useParams, useRouter } from "next/navigation";
import { Ban, Banknote, Download, Receipt, Wallet } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { EmptyState, KpiCard, PageHeader, Panel, PanelHeader, Segmented, StatusBadge } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { addDias, dataSP, inicioDoDiaSPemUTC } from "@/lib/fuso";
import { formatDataHora, formatMoney } from "@/lib/format";
import { baixarCSV } from "@/lib/csv";
import type { Transacao } from "@/lib/data/financas-admin";

const MESES_ABREV = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const metodoLabel: Record<string, string> = { pix: "Pix", debito: "Débito", credito: "Crédito" };
const statusLabel: Record<string, string> = { recebido: "Aprovada", em_preparo: "Aprovada", finalizado: "Aprovada", cancelado: "Cancelada" };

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

export function FinancasView({ nomeLoja, transacoes, temIfood = false, topo }: { nomeLoja: string; transacoes: Transacao[]; temIfood?: boolean; topo?: ReactNode }) {
  const router = useRouter();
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
  // cancelado com estorno pendente ainda não voltou pro cliente: não conta como reembolsado
  const valorReembolsado = somar(canceladas.filter((t) => t.estorno_status !== "pendente"), "valor");
  const valorAEstornar = somar(canceladas.filter((t) => t.estorno_status === "pendente"), "valor");
  const comissoes = aprovadas.reduce((s, t) => s + (t.comissao_plataforma ?? 0), 0);
  const semTaxa = aprovadas.filter((t) => t.taxa_pendente).length;
  const [conciliando, setConciliando] = useState(false);
  const [avisoConciliacao, setAvisoConciliacao] = useState<string | null>(null);
  async function conciliar() {
    setConciliando(true);
    setAvisoConciliacao(null);
    try {
      const r = await fetch("/api/pagamento/conciliar-taxa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lojaSlug }) });
      const dados = await r.json();
      if (!r.ok) throw new Error(dados.error);
      setAvisoConciliacao(dados.gravadas > 0 ? `${dados.gravadas} ${dados.gravadas === 1 ? "taxa registrada" : "taxas registradas"}.` : "O Mercado Pago ainda não informou a taxa. Tente mais tarde.");
      if (dados.gravadas > 0) router.refresh();
    } catch {
      setAvisoConciliacao("Não deu pra buscar as taxas agora. Tente de novo.");
    } finally {
      setConciliando(false);
    }
  }
  const anteriorAprovadas = doAnterior?.filter((t) => t.status !== "cancelado") ?? null;
  const faturamentoAnterior = anteriorAprovadas ? somar(anteriorAprovadas, "valor") : null;

  const [visao, setVisao] = useState<"Por dia" | "Por mês">("Por dia");

  // por dia: dentro do período escolhido acima (com dias vazios preenchidos).
  // por mês: agrupa todas as vendas aprovadas do período por mês (não só o
  // período em si), pra dar visão de tendência mesmo com filtro curto.
  const evolucaoDiaria = useMemo(() => {
    const porDia = new Map<string, number>();
    aprovadas.forEach((t) => {
      const dia = dataSP(new Date(t.criado_em));
      porDia.set(dia, (porDia.get(dia) ?? 0) + t.valor);
    });
    let dias: string[];
    if (periodo === "Tudo") {
      dias = [...porDia.keys()].sort();
    } else {
      const f = faixas(periodo, agora);
      dias = [];
      for (let d = f.inicio; d < f.fim; d = addDias(d, 1)) dias.push(dataSP(d));
    }
    return dias.map((d) => ({ label: `${d.slice(8)}/${d.slice(5, 7)}`, valor: porDia.get(d) ?? 0 }));
  }, [aprovadas, periodo, agora]);

  const evolucaoMensal = useMemo(() => {
    const porMes = new Map<string, number>();
    aprovadas.forEach((t) => {
      const mes = dataSP(new Date(t.criado_em)).slice(0, 7);
      porMes.set(mes, (porMes.get(mes) ?? 0) + t.valor);
    });
    const meses = [...porMes.keys()].sort();
    return meses.map((m) => {
      const [ano, mes] = m.split("-");
      return { label: `${MESES_ABREV[Number(mes) - 1]}/${ano.slice(2)}`, valor: porMes.get(m)! };
    });
  }, [aprovadas]);

  const evolucao = visao === "Por dia" ? evolucaoDiaria : evolucaoMensal;

  const ticketMedio = aprovadas.length > 0 ? faturamento / aprovadas.length : 0;

  const porMetodo = useMemo(() => {
    const mapa = new Map<string, { qtd: number; valor: number }>();
    aprovadas.forEach((t) => {
      const nome = t.metodo ? (metodoLabel[t.metodo] ?? t.metodo) : t.gateway;
      const atual = mapa.get(nome) ?? { qtd: 0, valor: 0 };
      mapa.set(nome, { qtd: atual.qtd + 1, valor: atual.valor + t.valor });
    });
    return [...mapa.entries()].map(([nome, v]) => ({ nome, ...v })).sort((x, y) => y.valor - x.valor);
  }, [aprovadas]);

  function exportarCsv() {
    const dec = (n: number) => n.toFixed(2).replace(".", ",");
    baixarCSV(`receita-${dataSP(new Date())}.csv`, [
      ["Data", "Valor", "Taxa", ...(comissoes > 0 ? ["Taxa MesaViva"] : []), "Valor líquido", "Método", "Status"],
      ...noPeriodo.map((t) => [
        formatDataHora(t.criado_em),
        dec(t.valor),
        t.taxa_pendente ? "a conciliar" : dec(t.taxa_gateway),
        ...(comissoes > 0 ? [dec(t.comissao_plataforma ?? 0)] : []),
        t.taxa_pendente ? "pendente" : dec(t.valor_liquido),
        t.metodo ? (metodoLabel[t.metodo] ?? t.metodo) : t.gateway,
        statusLabel[t.status] ?? t.status,
      ]),
    ]);
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader
          title="Receita"
          description={
            temIfood
              ? "Receita dos pedidos pagos no site. Vendas do iFood não entram aqui: o iFood repassa direto à sua conta (veja o recorte no Dashboard)."
              : "Visão completa da receita, recebíveis e formas de pagamento."
          }
          action={<Segmented items={periodos} value={periodo} onChange={(v) => { setPeriodo(v as Periodo); setVisiveis(POR_PAGINA); }} />}
        />

        {topo}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            label="Vendas brutas"
            value={formatMoney(faturamento)}
            change={faturamentoAnterior === null ? undefined : variacao(faturamento, faturamentoAnterior)}
            caption={faturamentoAnterior === null ? "pedidos aprovados" : "vs. período anterior"}
            icon={<Banknote />}
          />
          <KpiCard
            label="Taxas e reembolsos"
            value={taxas + comissoes + valorReembolsado > 0 ? `- ${formatMoney(taxas + comissoes + valorReembolsado)}` : formatMoney(0)}
            caption={
              comissoes > 0
                ? `${formatMoney(taxas)} do gateway + ${formatMoney(comissoes)} MesaViva + ${formatMoney(valorReembolsado)} reembolsados`
                : valorReembolsado > 0
                ? `${formatMoney(taxas)} de taxas + ${formatMoney(valorReembolsado)} reembolsados`
                : taxas > 0
                  ? `${formatMoney(taxas)} de taxas do gateway`
                  : "nenhum no período"
            }
            icon={<Ban />}
            tone="destructive"
          />
          <KpiCard label="Ticket médio" value={formatMoney(ticketMedio)} caption={`${aprovadas.length} ${aprovadas.length === 1 ? "pedido aprovado" : "pedidos aprovados"}`} icon={<Receipt />} />
          <KpiCard label="Valor líquido a receber" value={formatMoney(receitaLiquida)} caption="vendas − taxas − reembolsos" icon={<Wallet />} tone="primary" />
        </div>

        {(semTaxa > 0 || valorAEstornar > 0) && (
          <div role="status" className="space-y-2 rounded-xl border border-admin-border bg-admin-card px-4 py-3 text-sm">
            {semTaxa > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <b>Líquido pendente de conciliação:</b> {semTaxa === 1 ? "1 venda ainda não tem" : `${semTaxa} vendas ainda não têm`} a taxa informada pelo Mercado Pago.
                </span>
                <Button variant="outline" size="sm" disabled={conciliando} onClick={conciliar}>
                  {conciliando ? "Buscando..." : "Buscar taxas"}
                </Button>
              </div>
            )}
            {valorAEstornar > 0 && (
              <p className="text-admin-destructive">
                <b>Estorno pendente: {formatMoney(valorAEstornar)}.</b> São pedidos pagos e cancelados por falta de estoque. O valor só conta como reembolsado depois que você confirmar a devolução em Estoque.
              </p>
            )}
            {avisoConciliacao && <p className="text-admin-muted-foreground">{avisoConciliacao}</p>}
          </div>
        )}

        <Panel>
          <PanelHeader
            eyebrow="Ritmo"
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
                <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} minTickGap={20} />
                <YAxis tickLine={false} axisLine={false} fontSize={11} />
                <Tooltip
                  formatter={(v) => [formatMoney(Number(v)), ""]}
                  contentStyle={{ borderRadius: 6, border: "1px solid var(--admin-border)", fontSize: 11, padding: "4px 8px", whiteSpace: "nowrap" }}
                  itemStyle={{ fontSize: 11, padding: 0, whiteSpace: "nowrap" }}
                  labelStyle={{ fontSize: 11, marginBottom: 0 }}
                  wrapperStyle={{ whiteSpace: "nowrap" }}
                />
                <Area dataKey="valor" stroke="var(--admin-primary)" fill="url(#financeFill)" strokeWidth={2.5} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        {porMetodo.length > 0 && (
          <Panel>
            <PanelHeader eyebrow="Como pagam" title="Formas de pagamento" description="Vendas aprovadas no período" />
            <div className="divide-y divide-admin-border">
              {porMetodo.map((m) => (
                <div key={m.nome} className="flex items-center gap-4 px-5 py-3 text-sm">
                  <span className="w-24 font-medium">{m.nome}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-admin-muted">
                    <div className="h-full rounded-full bg-admin-primary" style={{ width: `${faturamento > 0 ? (m.valor / faturamento) * 100 : 0}%` }} />
                  </div>
                  <span className="w-12 text-right text-admin-muted-foreground">{faturamento > 0 ? Math.round((m.valor / faturamento) * 100) : 0}%</span>
                  <span className="w-28 text-right font-semibold">{formatMoney(m.valor)}</span>
                  <span className="hidden w-20 text-right text-admin-muted-foreground sm:block">{m.qtd} {m.qtd === 1 ? "pedido" : "pedidos"}</span>
                </div>
              ))}
            </div>
          </Panel>
        )}

        <Panel>
          <PanelHeader
            eyebrow="Extrato"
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
            <EmptyState illustration="receipt" title="Nenhuma transação no período" description="Assim que um pedido for pago, ele aparece aqui." />
          ) : (
            <>
              <ul className="divide-y divide-admin-border md:hidden">
                {noPeriodo.slice(0, visiveis).map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="font-extrabold tabular-nums">{formatMoney(t.valor)}</p>
                      <p className="truncate text-xs text-admin-muted-foreground">
                        {formatDataHora(t.criado_em)} · {t.metodo ? (metodoLabel[t.metodo] ?? t.metodo) : t.gateway}
                      </p>
                      {t.taxa_pendente && <p className="text-xs text-admin-muted-foreground">líquido pendente</p>}
                      {(t.taxa_gateway > 0 || !!t.comissao_plataforma) && !t.taxa_pendente && <p className="text-xs text-admin-muted-foreground">líquido {formatMoney(t.valor_liquido)}{t.comissao_plataforma ? ` (taxa MesaViva ${formatMoney(t.comissao_plataforma)})` : ""}</p>}
                    </div>
                    <StatusBadge status={statusLabel[t.status] ?? t.status} />
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">Data</TableHead>
                      <TableHead>Valor</TableHead>
                      <TableHead>Taxa</TableHead>
                      {comissoes > 0 && <TableHead>Taxa MesaViva</TableHead>}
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
                        <TableCell>{t.taxa_pendente ? <span className="text-xs text-admin-muted-foreground">a conciliar</span> : t.taxa_gateway > 0 ? formatMoney(t.taxa_gateway) : "—"}</TableCell>
                        {comissoes > 0 && <TableCell>{t.comissao_plataforma ? formatMoney(t.comissao_plataforma) : "—"}</TableCell>}
                        <TableCell className="font-semibold">{t.taxa_pendente ? <span className="text-xs font-normal text-admin-muted-foreground">pendente</span> : formatMoney(t.valor_liquido)}</TableCell>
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
