"use client";

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Banknote, Download, Receipt, ShoppingBag, UtensilsCrossed } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { EmptyState, KpiCard, PageHeader, Panel, PanelHeader, Segmented } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { baixarCSV } from "@/lib/csv";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { addDias, dataSP, inicioDoDiaSPemUTC } from "@/lib/fuso";
import { formatMoney } from "@/lib/format";
import { montarRelatorio, type PedidoRelatorio } from "@/lib/relatorios";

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

export function RelatoriosView({ nomeLoja, pedidos }: { nomeLoja: string; pedidos: PedidoRelatorio[] }) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [periodo, setPeriodo] = useState<Periodo>("30 dias");
  const [agora] = useState(() => new Date());

  const { atual, anterior } = useMemo(() => {
    const dias = DIAS_DO_PERIODO[periodo];
    const fim = addDias(inicioDoDiaSPemUTC(dataSP(agora)), 1);
    const inicio = addDias(fim, -dias);
    const inicioAnterior = addDias(inicio, -dias);
    const entre = (a: Date, b: Date) =>
      pedidos.filter((p) => {
        const d = new Date(p.criado_em);
        return d >= a && d < b;
      });
    return {
      atual: montarRelatorio(entre(inicio, fim)),
      // 90 dias não tem período anterior carregado (só guardamos 90 dias)
      anterior: periodo === "90 dias" ? null : montarRelatorio(entre(inicioAnterior, inicio)),
    };
  }, [pedidos, periodo, agora]);

  const horas = useMemo(() => {
    if (atual.porHora.length === 0) return [];
    const mapa = new Map(atual.porHora.map((h) => [h.hora, h.pedidos]));
    const primeira = atual.porHora[0].hora;
    const ultima = atual.porHora[atual.porHora.length - 1].hora;
    return Array.from({ length: ultima - primeira + 1 }, (_, i) => ({ label: `${primeira + i}h`, pedidos: mapa.get(primeira + i) ?? 0 }));
  }, [atual]);

  const melhorDia = atual.porDiaSemana.reduce((m, d) => (d.pedidos > m.pedidos ? d : m), atual.porDiaSemana[0]);
  const melhorHora = atual.porHora.reduce<{ hora: number; pedidos: number } | null>((m, h) => (!m || h.pedidos > m.pedidos ? h : m), null);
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

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader
          title="Relatórios"
          description="Como a sua loja está vendendo: o que sai mais, quando e como o cliente paga. Só pedidos pagos entram."
          action={
            <div className="flex flex-wrap items-center gap-2">
              {atual.pedidos > 0 && (
                <Button variant="outline" size="sm" onClick={exportarCsv}>
                  <Download /> Exportar CSV
                </Button>
              )}
              <Segmented items={periodos} value={periodo} onChange={(v) => setPeriodo(v as Periodo)} />
            </div>
          }
        />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Pedidos"
            value={String(atual.pedidos)}
            change={anterior ? variacao(atual.pedidos, anterior.pedidos) : undefined}
            caption={anterior ? "vs. período anterior" : "pagos no período"}
            icon={<ShoppingBag />}
          />
          <KpiCard
            label="Faturamento"
            value={formatMoney(atual.faturamento)}
            change={anterior ? variacao(atual.faturamento, anterior.faturamento) : undefined}
            caption={anterior ? "vs. período anterior" : "inclui pedidos do iFood"}
            icon={<Banknote />}
          />
          <KpiCard
            label="Ticket médio"
            value={formatMoney(atual.ticketMedio)}
            change={anterior ? variacao(atual.ticketMedio, anterior.ticketMedio) : undefined}
            caption="por pedido"
            icon={<Receipt />}
          />
          <KpiCard
            label="Itens vendidos"
            value={String(atual.itensVendidos)}
            caption={
              atual.clientesDistintos > 0
                ? `${atual.clientesRecorrentes} de ${atual.clientesDistintos} clientes pediram mais de uma vez`
                : "unidades no período"
            }
            icon={<UtensilsCrossed />}
          />
        </div>

        {atual.pedidos === 0 ? (
          <Panel>
            <EmptyState title="Sem vendas no período" description="Escolha um período maior ou aguarde os primeiros pedidos pagos." />
          </Panel>
        ) : (
          <>
            <div className="grid gap-6 xl:grid-cols-2">
              <Panel>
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
                        <div className="h-full rounded-full bg-admin-primary" style={{ width: `${((ordem === "Quantidade" ? p.quantidade : p.receita) / maxVendido) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ol>
              </Panel>

              <Panel>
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
                      <Bar dataKey="pedidos" fill="var(--admin-primary)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Panel>
            </div>

            <Panel>
              <PanelHeader
                title="Horários de pico"
                description={melhorHora ? `Hora mais movimentada: ${melhorHora.hora}h (${plural(melhorHora.pedidos, "pedido", "pedidos")}). Horário de Brasília.` : undefined}
              />
              <div className="h-64 p-5">
                <ResponsiveContainer>
                  <BarChart data={horas} margin={{ left: -20, right: 5 }}>
                    <CartesianGrid vertical={false} stroke="var(--admin-border)" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} interval="preserveStartEnd" />
                    <YAxis tickLine={false} axisLine={false} fontSize={11} allowDecimals={false} />
                    <Tooltip {...tooltipProps} formatter={(v) => [`${v} pedidos`, ""]} />
                    <Bar dataKey="pedidos" fill="var(--admin-primary)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <div className="grid gap-6 xl:grid-cols-2">
              <TabelaPartes titulo="Por origem" descricao="De onde vieram os pedidos" coluna="Origem" linhas={atual.porOrigem.map((o) => ({ nome: o.origem, pedidos: o.pedidos, receita: o.receita }))} total={atual.faturamento} />
              <TabelaPartes titulo="Formas de pagamento" descricao="Como o cliente pagou" coluna="Forma" linhas={atual.porMetodo.map((m) => ({ nome: m.metodo, pedidos: m.pedidos, receita: m.receita }))} total={atual.faturamento} />
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}

function TabelaPartes({
  titulo,
  descricao,
  coluna,
  linhas,
  total,
}: {
  titulo: string;
  descricao: string;
  coluna: string;
  linhas: { nome: string; pedidos: number; receita: number }[];
  total: number;
}) {
  return (
    <Panel>
      <PanelHeader title={titulo} description={descricao} />
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">{coluna}</TableHead>
              <TableHead>Pedidos</TableHead>
              <TableHead>Valor</TableHead>
              <TableHead>%</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {linhas.map((l) => (
              <TableRow key={l.nome}>
                <TableCell className="pl-5 font-semibold">{l.nome}</TableCell>
                <TableCell>{l.pedidos}</TableCell>
                <TableCell>{formatMoney(l.receita)}</TableCell>
                <TableCell className="text-admin-muted-foreground">
                  {total > 0 ? `${((l.receita / total) * 100).toFixed(0)}%` : "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Panel>
  );
}
