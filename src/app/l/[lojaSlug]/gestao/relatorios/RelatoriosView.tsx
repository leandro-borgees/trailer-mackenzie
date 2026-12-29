"use client";

import { NomeCanal } from "@/components/admin/teifood/origem-badge";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Download, Lightbulb } from "lucide-react";
import { AppShell } from "@/components/admin/teifood/app-shell";
import { EmptyState, KpiCard, PageHeader, Panel, PanelHeader, Segmented } from "@/components/admin/teifood/shared";
import { Button } from "@/components/ui/shadcn/button";
import { baixarCSV } from "@/lib/csv";
import { addDias, dataSP, inicioDoDiaSPemUTC } from "@/lib/fuso";
import { formatMoney, plural } from "@/lib/format";
import { cn } from "@/lib/cn";
import { mapaDeCalor, montarRelatorio, NOMES_DIAS, type PedidoRelatorio } from "@/lib/relatorios";
import { NomeMarca } from "@/components/admin/visoes/NomeMarca";

type Periodo = "Hoje" | "7 dias" | "30 dias" | "90 dias" | "Tudo";
const periodos: Periodo[] = ["Hoje", "7 dias", "30 dias", "90 dias", "Tudo"];
// "Tudo" é só pro histórico importado de outro sistema (Gestão > Clientes > Importação), que não
// tem o corte de 90 dias dos pedidos reais — sem essa opção, migração antiga não aparecia aqui.
const DIAS_DO_PERIODO: Record<Periodo, number> = { Hoje: 1, "7 dias": 7, "30 dias": 30, "90 dias": 90, Tudo: 36500 };

const variacao = (atual: number, anterior: number) => {
  if (anterior === 0) return atual > 0 ? "+100%" : undefined;
  const pct = ((atual - anterior) / anterior) * 100;
  return `${pct >= 0 ? "+" : ""}${pct.toFixed(1).replace(".", ",")}%`;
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
  // o período fica na URL (?dias=) e acompanha a troca de aba
  const diasNaUrl = Number(useSearchParams().get("dias"));
  const [periodo, mudarPeriodo] = useState<Periodo>(periodos.find((p) => DIAS_DO_PERIODO[p] === diasNaUrl) ?? "30 dias");
  const setPeriodo = (p: Periodo) => {
    mudarPeriodo(p);
    window.history.replaceState(null, "", `?dias=${DIAS_DO_PERIODO[p]}`);
  };
  const [agora] = useState(() => new Date());

  const { lista, atual, anterior, inicio, fim } = useMemo(() => {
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
      inicio,
      fim,
      lista: doPeriodo,
      atual: montarRelatorio(doPeriodo),
      // 90 dias e Tudo não têm período anterior pra comparar (os pedidos reais só vêm dos últimos 90 dias)
      anterior: periodo === "90 dias" || periodo === "Tudo" ? null : montarRelatorio(entre(inicioAnterior, inicio)),
    };
  }, [pedidos, periodo, agora]);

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

  const delta = (a: number, b: number | undefined) => (b === undefined ? undefined : variacao(a, b));
  const legenda = (v: string | undefined) => (v ? "vs. anterior" : "No período");
  // mesma base do gráfico de crescimento: quem entrou dentro do período escolhido
  const novosClientes = entradasClientes?.filter((e) => new Date(e) >= inicio && new Date(e) < fim).length;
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
  // semana começando na segunda, como no resto da leitura; o índice original (0 = domingo) segue valendo na matriz
  const semana = [1, 2, 3, 4, 5, 6, 0];
  const barrasDias = semana.map((d) => ({ rotulo: NOMES_DIAS[d], valor: atual.porDiaSemana[d].pedidos }));
  const barrasHoras = horasVisiveis.map((h) => ({ rotulo: `${h}h`, valor: atual.porHora.find((x) => x.hora === h)?.pedidos ?? 0 }));
  // empate no topo não tem "melhor": não destaca nem anuncia
  const unico = (itens: typeof barrasHoras) => {
    const max = Math.max(0, ...itens.map((i) => i.valor));
    const topo = itens.filter((i) => i.valor === max);
    return max > 0 && topo.length === 1 ? topo[0] : undefined;
  };
  const horaForte = unico(barrasHoras);
  const diaForte = unico(barrasDias);

  const crescimento = (
    <Panel className="min-w-0">
      <PanelHeader title="Crescimento da base de clientes" description="Total acumulado nos últimos 6 meses (TeiFood, integrações e cadastros). Não muda com o período escolhido." />
      {evolucao ? (
        <Barras rotulo="Clientes na base por mês" itens={evolucao.map((e) => ({ rotulo: e.label, valor: e.total }))} unidade={["cliente", "clientes"]} />
      ) : (
        <p role="status" className="p-4 text-sm text-admin-muted-foreground">Indisponível agora.</p>
      )}
    </Panel>
  );

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-4">
        <PageHeader
          title="Relatórios"
          description={<>Só pedidos pagos entram. <Link href={`/l/${lojaSlug}/gestao/desempenho`} className="font-bold underline">Filtrar por canal e datas</Link></>}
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
          <div className="grid grid-cols-2 gap-3 lg:gap-4 xl:grid-cols-4 max-sm:[&_section>p]:text-xl [&_section>p]:whitespace-nowrap">
            <KpiCard label="Pedidos" value={String(atual.pedidos)} change={delta(atual.pedidos, anterior?.pedidos)} caption={atual.pedidos ? legenda(delta(atual.pedidos, anterior?.pedidos)) : "Sem pedido pago no período"} />
            <KpiCard
              label="Ticket médio"
              value={formatMoney(atual.ticketMedio)}
              change={delta(atual.ticketMedio, anterior?.ticketMedio)}
              caption={atual.ticketMedio ? legenda(delta(atual.ticketMedio, anterior?.ticketMedio)) : "Sem pedido pago no período"}
            />
            <KpiCard
              label="Faturamento"
              value={formatMoney(atual.faturamento)}
              situacao="pronto"
              change={delta(atual.faturamento, anterior?.faturamento)}
              caption={atual.faturamento ? legenda(delta(atual.faturamento, anterior?.faturamento)) : "Sem pedido pago no período"}
            />
            <KpiCard
              label="Novos clientes"
              value={novosClientes === undefined ? "—" : String(novosClientes)}
              caption={novosClientes === undefined ? "Indisponível agora" : novosClientes ? "No período" : "Ninguém comprou pela primeira vez"}
            />
          </div>
          <p className="mt-2 text-xs text-admin-muted-foreground">{complementos.join(" · ")}.</p>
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
          <>
            <Panel>
              <EmptyState
                title="Sem vendas no período"
                description="Divulgue o link do cardápio ou crie um post de um produto."
                action={
                  <Button asChild variant="outline" className="mt-3 h-11">
                    <Link href={`/l/${lojaSlug}/gestao/marketing/conteudo`}>Criar post</Link>
                  </Button>
                }
              />
            </Panel>
            {crescimento}
          </>
        ) : (
          <>
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel className="min-w-0">
                <PanelHeader
                  title="Vendas por dia da semana"
                  description={diaForte ? `Melhor dia: ${diaForte.rotulo} (${plural(diaForte.valor, "pedido", "pedidos")})` : undefined}
                />
                <Barras rotulo="Pedidos por dia da semana" itens={barrasDias} unidade={["pedido", "pedidos"]} destaque={diaForte?.rotulo} />
              </Panel>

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
                        <div className="h-full rounded-full bg-(--mv-despachar)" style={{ width: `${((ordem === "Quantidade" ? p.quantidade : p.receita) / maxVendido) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ol>
              </Panel>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <Panel className="min-w-0">
                <PanelHeader
                  title="Horários de pico"
                  description={horaForte ? `Melhor horário: ${horaForte.rotulo} (${plural(horaForte.valor, "pedido", "pedidos")}), somando os dias. Horário de Brasília.` : undefined}
                />
                <Barras rotulo="Pedidos por hora" itens={barrasHoras} unidade={["pedido", "pedidos"]} destaque={horaForte?.rotulo} />
              </Panel>
              {crescimento}
            </div>

            <Panel>
              <PanelHeader
                title="Movimento por dia e hora"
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
                      <span key={h} className="text-center text-xs font-bold text-admin-muted-foreground">
                        {h}h
                      </span>
                    ))}
                    {semana.map((dia) => {
                      const nome = NOMES_DIAS[dia];
                      return (
                        <div key={nome} className="contents">
                          <span className="self-center text-xs font-bold text-admin-muted-foreground">{nome}</span>
                          {horasVisiveis.map((h) => {
                            const n = calor.matriz[dia][h];
                            return (
                              <div
                                key={h}
                                title={`${nome} ${h}h: ${plural(n, "pedido", "pedidos")}`}
                                className={cn("grid h-8 place-items-center rounded-md text-xs font-extrabold", n === 0 ? "bg-admin-muted" : n / calor.max > 0.55 ? "text-admin-ink-foreground" : "text-admin-foreground")}
                                style={n === 0 ? undefined : { backgroundColor: `color-mix(in oklch, var(--admin-ink) ${Math.round(12 + (n / calor.max) * 88)}%, transparent)` }}
                              >
                                {n > 0 ? n : ""}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </Panel>

            <div className="grid gap-4 lg:grid-cols-2">
              <TabelaPartes titulo="Por origem" coluna="Origem" linhas={atual.porOrigem.map((o) => ({ nome: o.origem, pedidos: o.pedidos, receita: o.receita }))} total={atual.faturamento} />
              <TabelaPartes titulo="Formas de pagamento" coluna="Forma" linhas={atual.porMetodo.map((m) => ({ nome: m.metodo, pedidos: m.pedidos, receita: m.receita }))} total={atual.faturamento} />
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}

/** Barras verticais; o maior valor real fica em verde (o texto do painel diz qual é). */
function Barras({
  rotulo,
  itens,
  unidade,
  destaque,
}: {
  rotulo: string;
  itens: { rotulo: string; valor: number }[];
  unidade: [string, string];
  destaque?: string;
}) {
  const max = Math.max(...itens.map((i) => i.valor), 1);
  const muitas = itens.length > 12;
  return (
    <ul aria-label={rotulo} className={cn("flex h-60 max-w-[920px] items-stretch px-4 pb-3 pt-4", muitas ? "gap-0.5 sm:gap-1" : "gap-2 sm:gap-3")}>
      {itens.map((i, n) => (
        <li key={i.rotulo} title={`${i.rotulo}: ${plural(i.valor, ...unidade)}`} className="flex min-w-0 flex-1 flex-col items-center gap-1">
          <span className="sr-only">
            {i.rotulo}: {plural(i.valor, ...unidade)}
          </span>
          <div aria-hidden className="flex w-full flex-1 flex-col items-center justify-end border-b border-admin-border">
            <span className={cn("mb-1 text-xs font-bold tabular-nums text-admin-muted-foreground", muitas && "text-xs max-sm:hidden")}>{i.valor}</span>
            <div className="w-full" style={{ height: `${(i.valor / max) * 85}%` }}>
              <div
                className={cn("h-full rounded-t-[5px]", i.rotulo === destaque ? "bg-mostarda" : "bg-mostarda/40")}
              />
            </div>
          </div>
          {/* com muitas barras, só um rótulo a cada três pra não encavalar */}
          <span aria-hidden className={cn("h-4 whitespace-nowrap text-xs text-admin-muted-foreground", muitas && n % 3 !== 0 && "invisible")}>
            {i.rotulo}
          </span>
        </li>
      ))}
    </ul>
  );
}

function TabelaPartes({
  titulo,
  descricao,
  linhas,
  total,
}: {
  titulo: string;
  descricao?: string;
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
                <span className="min-w-0 truncate font-bold">{l.nome === "TeiFood" ? <NomeCanal texto={l.nome} /> : <NomeMarca texto={l.nome} />}</span>
                <span className="shrink-0 text-admin-muted-foreground">
                  {plural(l.pedidos, "pedido", "pedidos")} · <b className="text-admin-foreground">{formatMoney(l.receita)}</b>
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-3">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-admin-muted">
                  <div className="h-full rounded-full bg-(--mv-despachar)" style={{ width: `${pct}%` }} />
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
