"use client";

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Download, Lightbulb } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { COR_SITUACAO, EmptyState, Indicadores, PageHeader, Panel, PanelHeader, Segmented } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { baixarCSV } from "@/lib/csv";
import { addDias, dataSP, inicioDoDiaSPemUTC } from "@/lib/fuso";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import { mapaDeCalor, montarRelatorio, NOMES_DIAS, type PedidoRelatorio } from "@/lib/relatorios";

type Periodo = "Hoje" | "7 dias" | "30 dias" | "90 dias";
const periodos: Periodo[] = ["Hoje", "7 dias", "30 dias", "90 dias"];
const DIAS_DO_PERIODO: Record<Periodo, number> = { Hoje: 1, "7 dias": 7, "30 dias": 30, "90 dias": 90 };

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

const variacao = (atual: number, anterior: number) => {
  if (anterior === 0) return atual > 0 ? "+100%" : undefined;
  const pct = ((atual - anterior) / anterior) * 100;
  return `${pct >= 0 ? "+" : ""}${pct.toFixed(1).replace(".", ",")}%`;
};

const tooltipProps = {
  contentStyle: { borderRadius: 6, border: "1px solid var(--admin-border)", fontSize: 11, padding: "4px 8px", whiteSpace: "nowrap" as const },
  itemStyle: { fontSize: 11, padding: 0, whiteSpace: "nowrap" as const },
  labelStyle: { fontSize: 11, marginBottom: 0 },
  cursor: { fill: "var(--admin-muted)" },
};

const MESES_ABREV = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

// total acumulado de clientes por mês, nos últimos 6 meses (o mês atual vai até agora)
function crescimentoDaBase(entradas: string[], agora: Date) {
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(agora.getFullYear(), agora.getMonth() - (5 - i), 1);
    const fim = i === 5 ? agora : new Date(d.getFullYear(), d.getMonth() + 1, 1);
    return { label: `${MESES_ABREV[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`, total: entradas.filter((e) => new Date(e) < fim).length };
  });
}

export function RelatoriosView({
  nomeLoja,
  pedidos,
  entradasClientes,
}: {
  nomeLoja: string;
  pedidos: PedidoRelatorio[];
  /** quando cada cliente entrou na base; null se não deu pra ler */
  entradasClientes: string[] | null;
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [periodo, setPeriodo] = useState<Periodo>("30 dias");
  const [agora] = useState(() => new Date());

  const { lista, atual, anterior } = useMemo(() => {
    const dias = DIAS_DO_PERIODO[periodo];
    const fim = addDias(inicioDoDiaSPemUTC(dataSP(agora)), 1);
    const inicio = addDias(fim, -dias);
    const inicioAnterior = addDias(inicio, -dias);
    const entre = (a: Date, b: Date) =>
      pedidos.filter((p) => {
        const d = new Date(p.criado_em);
        return d >= a && d < b;
      });
    const doPeriodo = entre(inicio, fim);
    return {
      lista: doPeriodo,
      atual: montarRelatorio(doPeriodo),
      // 90 dias não tem período anterior carregado (só guardamos 90 dias)
      anterior: periodo === "90 dias" ? null : montarRelatorio(entre(inicioAnterior, inicio)),
    };
  }, [pedidos, periodo, agora]);

  const melhorDia = atual.porDiaSemana.reduce((m, d) => (d.pedidos > m.pedidos ? d : m), atual.porDiaSemana[0]);
  const calor = useMemo(() => mapaDeCalor(lista), [lista]);
  const pico = useMemo(() => {
    let melhor: { dia: number; hora: number; n: number } | null = null;
    calor.matriz.forEach((linha, dia) => linha.forEach((n, hora) => (n > (melhor?.n ?? 0) ? (melhor = { dia, hora, n }) : null)));
    return melhor as { dia: number; hora: number; n: number } | null;
  }, [calor]);
  const horasVisiveis = useMemo(() => {
    const comPedido = calor.matriz.flatMap((linha) => linha.map((n, h) => (n > 0 ? h : -1))).filter((h) => h >= 0);
    if (!comPedido.length) return [] as number[];
    const a = Math.min(...comPedido);
    const b = Math.max(...comPedido);
    return Array.from({ length: b - a + 1 }, (_, i) => a + i);
  }, [calor]);
  const destaques = useMemo(() => {
    const frases: string[] = [];
    if (anterior && anterior.ticketMedio > 0 && atual.ticketMedio > 0) {
      const pct = Math.round(((atual.ticketMedio - anterior.ticketMedio) / anterior.ticketMedio) * 100);
      if (Math.abs(pct) >= 3) frases.push(`Seu ticket médio ${pct > 0 ? "subiu" : "caiu"} ${Math.abs(pct)}% em relação ao período anterior.`);
    }
    if (pico && pico.n > 1) frases.push(`${NOMES_DIAS[pico.dia]} às ${pico.hora}h é o seu horário de pico (${pico.n} pedidos).`);
    if (atual.maisVendidos[0]) frases.push(`${atual.maisVendidos[0].nome} é o campeão do período, com ${atual.maisVendidos[0].quantidade} un.`);
    const ifood = atual.porOrigem.find((o) => o.origem === "iFood");
    if (ifood && atual.pedidos > 0) frases.push(`${Math.round((ifood.pedidos / atual.pedidos) * 100)}% dos pedidos vieram do iFood.`);
    return frases.slice(0, 4);
  }, [atual, anterior, pico]);
  const [ordem, setOrdem] = useState<"Quantidade" | "Receita">("Quantidade");
  const topProdutos = useMemo(
    () => (ordem === "Quantidade" ? atual.maisVendidos : [...atual.produtos].sort((a, b) => b.receita - a.receita).slice(0, 10)),
    [atual, ordem],
  );
  const maxVendido = Math.max(...topProdutos.map((p) => (ordem === "Quantidade" ? p.quantidade : p.receita)), 1);

  function exportarCsv() {
    const dec = (n: number) => n.toFixed(2).replace(".", ",");
    baixarCSV(`relatorio-vendas-${periodo.replace(" ", "")}-${dataSP(new Date())}.csv`, [
      ["Resumo", periodo],
      ["Pedidos", String(atual.pedidos)],
      ["Faturamento", dec(atual.faturamento)],
      ["Ticket médio", dec(atual.ticketMedio)],
      ["Taxas de entrega (já no faturamento)", dec(atual.taxasEntrega)],
      ["Pedidos com entrega", String(atual.pedidosEntrega)],
      ["Desconto dado em promoções", dec(atual.descontoDado)],
      ["Itens vendidos", String(atual.itensVendidos)],
      [],
      ["Produto", "Unidades", "Receita"],
      ...atual.produtos.map((p) => [p.nome, String(p.quantidade), dec(p.receita)]),
      [],
      ["Origem", "Pedidos", "Receita"],
      ...atual.porOrigem.map((o) => [o.origem, String(o.pedidos), dec(o.receita)]),
      [],
      ["Forma de pagamento", "Pedidos", "Receita"],
      ...atual.porMetodo.map((m) => [m.metodo, String(m.pedidos), dec(m.receita)]),
    ]);
  }

  const delta = (a: number, b: number | undefined) => {
    const v = b === undefined ? undefined : variacao(a, b);
    return v ? <span className={cn("font-bold", v.startsWith("-") ? COR_SITUACAO.erro : COR_SITUACAO.pronto)}>{v}</span> : undefined;
  };
  // no celular o valor em reais precisa caber em um terço da tela, sem quebrar
  const dinheiro = (v: string) => <span className="whitespace-nowrap text-[15px] sm:text-2xl">{v}</span>;
  const complementos = [
    plural(atual.itensVendidos, "item vendido", "itens vendidos"),
    atual.clientesDistintos > 0 ? `${atual.clientesRecorrentes} de ${atual.clientesDistintos} clientes pediram mais de uma vez` : null,
    atual.taxasEntrega > 0
      ? `faturamento inclui ${formatMoney(atual.taxasEntrega)} de taxa de entrega (${plural(atual.pedidosEntrega, "pedido", "pedidos")})`
      : null,
    atual.descontoDado > 0 ? `${formatMoney(atual.descontoDado)} dados em promoções` : null,
  ].filter(Boolean);
  const horariosFortes = calor.matriz
    .flatMap((linha, dia) => linha.map((n, hora) => ({ dia, hora, n })))
    .filter((h) => h.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 5);
  const evolucao = entradasClientes ? crescimentoDaBase(entradasClientes, agora) : null;

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-4">
        <PageHeader
          title="Relatórios"
          description="Só pedidos pagos entram."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Segmented items={periodos} value={periodo} onChange={(v) => setPeriodo(v as Periodo)} />
              {atual.pedidos > 0 && (
                <Button variant="outline" size="sm" className="h-11" onClick={exportarCsv}>
                  <Download /> Exportar CSV
                </Button>
              )}
            </div>
          }
        />

        <div>
          <Indicadores
            itens={[
              { rotulo: "Pedidos", valor: String(atual.pedidos), detalhe: delta(atual.pedidos, anterior?.pedidos) },
              { rotulo: "Faturamento", valor: dinheiro(formatMoney(atual.faturamento)), detalhe: delta(atual.faturamento, anterior?.faturamento) },
              { rotulo: "Ticket médio", valor: dinheiro(formatMoney(atual.ticketMedio)), detalhe: delta(atual.ticketMedio, anterior?.ticketMedio) },
            ]}
          />
          <p className="mt-2 text-xs text-admin-muted-foreground">
            {complementos.join(" · ")}.{anterior && " Percentuais comparam com o período anterior."}
          </p>
        </div>

        {destaques.length > 0 && (
          <details className="group rounded-xl border border-admin-border bg-admin-card px-4 text-sm">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-2 font-semibold">
              <Lightbulb className="size-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">{destaques[0]}</span>
              {destaques.length > 1 && (
                <span className="shrink-0 text-xs font-bold text-admin-muted-foreground underline group-open:hidden">mais {destaques.length - 1}</span>
              )}
            </summary>
            {destaques.length > 1 && (
              <ul className="space-y-1.5 pb-3 pl-6">
                {destaques.slice(1).map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            )}
          </details>
        )}

        {atual.pedidos === 0 ? (
          <Panel>
            <EmptyState title="Sem vendas no período" description="Escolha um período maior ou aguarde os primeiros pedidos pagos." />
          </Panel>
        ) : (
          <>
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel className="min-w-0">
                <PanelHeader
                  title="Mais vendidos"
                  description={`Top 10 do período, por ${ordem === "Quantidade" ? "unidades vendidas" : "receita"}`}
                  action={<Segmented items={["Quantidade", "Receita"]} value={ordem} onChange={(v) => setOrdem(v as "Quantidade" | "Receita")} />}
                />
                <ol className="space-y-3 p-5">
                  {topProdutos.map((p, i) => (
                    <li key={p.nome}>
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="min-w-0 truncate font-semibold text-admin-foreground">
                          <span className="mr-2 text-admin-muted-foreground">{i + 1}.</span>
                          {p.nome}
                        </span>
                        <span className="shrink-0 text-admin-muted-foreground">
                          {p.quantidade} un · {formatMoney(p.receita)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-admin-muted">
                        <div className="h-full rounded-full bg-admin-ink" style={{ width: `${((ordem === "Quantidade" ? p.quantidade : p.receita) / maxVendido) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ol>
              </Panel>

              <Panel className="min-w-0">
                <PanelHeader
                  title="Vendas por dia da semana"
                  description={melhorDia.pedidos > 0 ? `Melhor dia: ${melhorDia.dia} (${plural(melhorDia.pedidos, "pedido", "pedidos")})` : undefined}
                />
                <div className="h-64 p-5">
                  <ResponsiveContainer>
                    <BarChart data={atual.porDiaSemana} margin={{ left: -20, right: 5 }}>
                      <CartesianGrid vertical={false} stroke="var(--admin-border)" />
                      <XAxis dataKey="dia" tickLine={false} axisLine={false} fontSize={11} />
                      <YAxis tickLine={false} axisLine={false} fontSize={11} allowDecimals={false} />
                      <Tooltip {...tooltipProps} formatter={(v) => [plural(Number(v), "pedido", "pedidos"), ""]} />
                      <Bar dataKey="pedidos" fill="var(--admin-ink)" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Panel>
            </div>

            <Panel>
              <PanelHeader
                title="Horários de pico"
                description={pico ? `Mais movimentado: ${NOMES_DIAS[pico.dia]} às ${pico.hora}h (${plural(pico.n, "pedido", "pedidos")}). Horário de Brasília.` : undefined}
              />
              <ol className="divide-y divide-admin-border px-4 py-1 md:hidden">
                {horariosFortes.map((h) => (
                  <li key={`${h.dia}-${h.hora}`} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                    <span className="font-bold">
                      {NOMES_DIAS[h.dia]} às {h.hora}h
                    </span>
                    <span className="text-admin-muted-foreground">{plural(h.n, "pedido", "pedidos")}</span>
                  </li>
                ))}
              </ol>
              <div className="hidden overflow-x-auto p-4 md:block">
                <div className="min-w-[34rem]">
                  <div className="grid gap-1" style={{ gridTemplateColumns: `2.5rem repeat(${horasVisiveis.length}, minmax(0, 1fr))` }}>
                    <span />
                    {horasVisiveis.map((h) => (
                      <span key={h} className="text-center text-[10px] font-bold text-admin-muted-foreground">
                        {h}h
                      </span>
                    ))}
                    {NOMES_DIAS.map((nome, dia) => (
                      <div key={nome} className="contents">
                        <span className="self-center text-xs font-bold text-admin-muted-foreground">{nome}</span>
                        {horasVisiveis.map((h) => {
                          const n = calor.matriz[dia][h];
                          return (
                            <div
                              key={h}
                              title={`${nome} ${h}h: ${plural(n, "pedido", "pedidos")}`}
                              className={cn("grid h-8 place-items-center rounded-md text-[10px] font-extrabold", n === 0 ? "bg-admin-muted" : n / calor.max > 0.55 ? "text-admin-ink-foreground" : "text-admin-foreground")}
                              style={n === 0 ? undefined : { backgroundColor: `color-mix(in oklch, var(--admin-ink) ${Math.round(12 + (n / calor.max) * 88)}%, transparent)` }}
                            >
                              {n > 0 ? n : ""}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </Panel>

            <div className="grid gap-4 lg:grid-cols-2">
              <TabelaPartes titulo="Por origem" descricao="De onde vieram os pedidos" coluna="Origem" linhas={atual.porOrigem.map((o) => ({ nome: o.origem, pedidos: o.pedidos, receita: o.receita }))} total={atual.faturamento} />
              <TabelaPartes titulo="Formas de pagamento" descricao="Como o cliente pagou" coluna="Forma" linhas={atual.porMetodo.map((m) => ({ nome: m.metodo, pedidos: m.pedidos, receita: m.receita }))} total={atual.faturamento} />
            </div>
          </>
        )}

        <Panel className="min-w-0">
          <PanelHeader title="Crescimento da base de clientes" description="Total acumulado nos últimos 6 meses (site, integrações e cadastros). Não muda com o período escolhido." />
          {evolucao ? (
            <div className="h-56 p-4">
              <ResponsiveContainer>
                <AreaChart data={evolucao} margin={{ left: -20, right: 5 }}>
                  <CartesianGrid vertical={false} stroke="var(--admin-border)" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} />
                  <YAxis tickLine={false} axisLine={false} allowDecimals={false} fontSize={11} />
                  <Tooltip {...tooltipProps} formatter={(v) => [plural(Number(v), "cliente", "clientes"), ""]} />
                  <Area dataKey="total" stroke="var(--admin-ink)" fill="var(--admin-ink)" fillOpacity={0.08} strokeWidth={2.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p role="status" className="p-4 text-sm text-admin-muted-foreground">Indisponível agora.</p>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}

function TabelaPartes({
  titulo,
  descricao,
  linhas,
  total,
}: {
  titulo: string;
  descricao: string;
  coluna?: string;
  linhas: { nome: string; pedidos: number; receita: number }[];
  total: number;
}) {
  return (
    <Panel className="min-w-0">
      <PanelHeader title={titulo} description={descricao} />
      <ul className="space-y-4 p-5">
        {linhas.map((l) => {
          const pct = total > 0 ? Math.round((l.receita / total) * 100) : 0;
          return (
            <li key={l.nome}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate font-bold">{l.nome}</span>
                <span className="shrink-0 text-admin-muted-foreground">
                  {plural(l.pedidos, "pedido", "pedidos")} · <b className="text-admin-foreground">{formatMoney(l.receita)}</b>
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-3">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-admin-muted">
                  <div className="h-full rounded-full bg-admin-ink" style={{ width: `${pct}%` }} />
                </div>
                <span className="w-10 text-right text-xs font-bold tabular-nums text-admin-muted-foreground">{total > 0 ? `${pct}%` : "—"}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
