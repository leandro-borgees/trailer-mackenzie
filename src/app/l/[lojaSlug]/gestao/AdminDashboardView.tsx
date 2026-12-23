"use client";

// Início: o que fazer agora e como foi o dia. Só mostra o que dá pra calcular com
// dado real (DashboardStats). Comparação por período e mais vendidos ficam em Relatórios.
// Dado real via AdminDashboardSupabase, mock via AdminDashboardMock.
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, ChevronRight, ClipboardList, Copy, ExternalLink, Lightbulb, TrendingDown, TrendingUp } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { COR_SITUACAO, PageHeader, Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { useToast } from "@/components/ui/toast/toast-context";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/format";
import type { DashboardStats } from "@/lib/data/dashboard";

const FUSO = "America/Sao_Paulo";

const nomeDia: Record<string, string> = {
  dom: "Domingo",
  seg: "Segunda",
  ter: "Terça",
  qua: "Quarta",
  qui: "Quinta",
  sex: "Sexta",
  sáb: "Sábado",
};

function dataPorExtenso(): string {
  return new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: FUSO }).format(new Date());
}

/** Variação percentual em texto, ou null quando a base é zero. */
function variacao(atual: number, anterior: number): { texto: string; positiva: boolean } | null {
  if (anterior === 0) return atual > 0 ? { texto: "novo", positiva: true } : null;
  const pct = Math.round(((atual - anterior) / anterior) * 100);
  return { texto: pct === 0 ? "0%" : `${pct > 0 ? "+" : ""}${pct}%`, positiva: pct >= 0 };
}

/** Link público do cardápio da loja, pra copiar e mandar aos clientes. */
function LinkDoCardapio({ lojaSlug }: { lojaSlug: string }) {
  const { mostrarToast } = useToast();
  const caminho = `/l/${lojaSlug}`;

  async function copiar() {
    const url = `${window.location.origin}${caminho}`;
    try {
      await navigator.clipboard.writeText(url);
      mostrarToast("Link do cardápio copiado");
    } catch {
      // sem permissão de área de transferência: mostra o link pra copiar à mão
      mostrarToast(url);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <Button variant="outline" className="h-11" onClick={copiar}>
        <Copy /> Copiar link
      </Button>
      <Button asChild variant="outline" size="icon" className="size-11">
        <a href={caminho} target="_blank" rel="noreferrer" aria-label="Abrir cardápio">
          <ExternalLink />
        </a>
      </Button>
    </div>
  );
}

/** Espaços que a visão do turno preenche em volta dos indicadores e do "Antes do pico". */
export interface EncaixesDoTurno {
  /** quarto indicador, ao lado dos do turno */
  vendasHoje: { valor: string; nota: string; href: string };
  /** ocupa o lugar dos indicadores (loja sem vendas) */
  substituto?: ReactNode;
  /** ao lado de "Antes do pico" */
  children?: ReactNode;
  /** bloco abaixo dos dois */
  depois?: ReactNode;
}

export function AdminDashboardView({
  nomeLoja,
  stats,
  turno,
  periodo,
}: {
  /** desempenho por período, abaixo da operação */
  periodo?: ReactNode;
  nomeLoja: string;
  stats: DashboardStats;
  /** visão do turno: Agora e "Antes do pico" */
  turno: (encaixes: EncaixesDoTurno) => ReactNode;
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const base = `/l/${lojaSlug}/gestao`;
  const hoje = stats.periodos.hoje;

  // hoje contra ontem e contra a média dos 6 dias anteriores (inclui dias sem venda)
  const diasAnteriores = stats.vendas7Dias.slice(0, -1);
  const mediaAnteriores = diasAnteriores.length ? diasAnteriores.reduce((s, d) => s + d.total, 0) / diasAnteriores.length : 0;
  const vsOntem = variacao(hoje.atual.faturamento, hoje.anterior.faturamento);
  const vsMedia = variacao(hoje.atual.faturamento, mediaAnteriores);

  const { pedidosEmAberto, cardapio } = stats;
  const vendasChart = stats.vendas7Dias.map((v, i, todos) => {
    const ehHoje = i === todos.length - 1;
    return { dia: ehHoje ? "Hoje" : v.dia, total: v.total, hoje: ehHoje };
  });
  const totalSemana = stats.vendas7Dias.reduce((s, d) => s + d.total, 0);

  // dia mais fraco da semana (entre os que já fecharam), pra sugerir uma promoção
  const temVendaNaSemana = diasAnteriores.some((d) => d.total > 0);
  const maisFraco = temVendaNaSemana ? diasAnteriores.reduce((min, d) => (d.total < min.total ? d : min)) : null;

  const lojaNova = stats.periodos["30dias"].atual.pedidos === 0 && pedidosEmAberto.quantidade === 0;
  const passos: [string, string, string][] = [
    ["1", "Monte o cardápio", `${base}/cardapio`],
    ["2", "Defina o horário", `${base}/loja`],
    ["3", "Conecte o pagamento", `${base}/pagamentos`],
    ["4", "Compartilhe seu link", `/l/${lojaSlug}`],
  ];

  const comparacoes = [
    { rotulo: "ontem", v: vsOntem },
    { rotulo: "média dos 6 dias anteriores", v: vsMedia },
  ];
  const linha = "flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3";

  const vendas = (
    <Panel className="flex min-w-0 flex-col">
      <PanelHeader title="Vendas nos últimos 7 dias" description="Faturamento por dia, só pedidos pagos. Hoje em verde." />
      <div className="h-56 px-2 pt-1 sm:px-4">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={vendasChart} margin={{ top: 12, right: 8, left: -12, bottom: 0 }}>
            <defs>
              <linearGradient id="barra-vendas" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--mv-despachar)" />
                <stop offset="100%" stopColor="var(--mv-navy-2)" />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--admin-border)" />
            <XAxis dataKey="dia" tickLine={false} axisLine={false} fontSize={12} />
            <YAxis tickLine={false} axisLine={false} fontSize={11} />
            <Tooltip
              cursor={{ fill: "var(--admin-muted)" }}
              formatter={(v) => [formatMoney(Number(v)), "Faturamento"]}
              contentStyle={{ borderRadius: 11, border: "1px solid var(--admin-border)", boxShadow: "none" }}
            />
            <Bar dataKey="total" radius={[5, 5, 0, 0]} maxBarSize={56} isAnimationActive={false}>
              {vendasChart.map((d) => (
                <Cell key={d.dia} fill={d.hoje ? "var(--mv-sucesso)" : "url(#barra-vendas)"} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 divide-y divide-admin-border border-t border-admin-border px-4 text-sm">
        <p className={linha}>
          <b>Total dos 7 dias</b>
          <span className="font-bold tabular-nums">{formatMoney(totalSemana)}</span>
        </p>
        <p className={linha}>
          <b>Ticket médio hoje</b>
          <span className="font-bold tabular-nums">{hoje.atual.pedidos > 0 ? formatMoney(hoje.atual.ticketMedio) : "–"}</span>
        </p>
        {comparacoes.map(({ rotulo, v }) =>
          v ? (
            <p key={rotulo} className={linha}>
              <b>Hoje vs. {rotulo}</b>
              <span className={cn("flex items-center gap-1.5 font-bold", v.positiva ? COR_SITUACAO.pronto : COR_SITUACAO.erro)}>
                {v.positiva ? <TrendingUp className="size-4" aria-hidden /> : <TrendingDown className="size-4" aria-hidden />}
                {v.texto}
              </span>
            </p>
          ) : null,
        )}
        {hoje.atual.ifood && hoje.atual.ifood.pedidos > 0 && (
          <p className={linha}>
            <b>Hoje via iFood</b>
            <span className="font-bold tabular-nums">
              {hoje.atual.ifood.pedidos} · {formatMoney(hoje.atual.ifood.faturamento)}
            </span>
          </p>
        )}
      </div>
      <Button asChild variant="ghost" className="m-2 mt-auto h-11 justify-between">
        <Link href={`${base}/relatorios`}>
          Ver relatórios <ChevronRight />
        </Link>
      </Button>
    </Panel>
  );

  const primeirosPassos = (
    <Panel>
      <PanelHeader title="Primeiros passos" description="Quando entrar o primeiro pedido, o resumo do dia aparece aqui." />
      <ol className="grid gap-px overflow-hidden rounded-b-xl bg-admin-border sm:grid-cols-4">
        {passos.map(([n, rotulo, href]) => (
          <li key={n} className="bg-admin-card">
            <Link href={href} className="flex min-h-14 items-center gap-3 p-4 hover:bg-admin-muted">
              <span className="text-lg font-extrabold text-admin-muted-foreground">{n}</span>
              <span className="min-w-0 flex-1 text-sm font-extrabold">{rotulo}</span>
              <ArrowRight className="size-4 shrink-0" />
            </Link>
          </li>
        ))}
      </ol>
    </Panel>
  );

  const operacao = (
    <Panel>
      <PanelHeader title="Operação agora" />
      <div className="divide-y divide-admin-border px-4">
        <div className={linha}>
          <div className="min-w-0">
            <p className="font-bold">
              {pedidosEmAberto.quantidade === 0
                ? "Nenhum pedido em preparo"
                : `${pedidosEmAberto.quantidade} ${pedidosEmAberto.quantidade === 1 ? "pedido em preparo" : "pedidos em preparo"}`}
            </p>
            {pedidosEmAberto.quantidade > 0 && (
              <p className="text-xs text-admin-muted-foreground">
                {formatMoney(pedidosEmAberto.valorTotal)} no total
                {pedidosEmAberto.maisAntigoMinutos !== null && ` · o mais antigo espera há ${formatMinutos(pedidosEmAberto.maisAntigoMinutos)}`}
              </p>
            )}
          </div>
          <Button asChild variant="outline" className="h-11">
            <Link href={`${base}/pedidos`}>Ver fila</Link>
          </Button>
        </div>
        <div className={linha}>
          <div className="min-w-0">
            <p className="font-bold">Cardápio hoje</p>
            <p className="text-xs text-admin-muted-foreground">
              {cardapio.disponiveisHoje} de {cardapio.ativos} disponíveis
              {cardapio.indisponiveis.length === 0 && " · nenhum produto em falta"}
            </p>
            {cardapio.indisponiveis.length > 0 && (
              <>
                <p className={cn("mt-2 text-xs font-bold", COR_SITUACAO.erro)}>
                  {cardapio.indisponiveis.length} {cardapio.indisponiveis.length === 1 ? "produto em falta hoje" : "produtos em falta hoje"}
                </p>
                <ul className="mt-1 max-h-32 overflow-y-auto text-xs">
                  {cardapio.indisponiveis.map((nome, i) => (
                    <li key={`${nome}-${i}`} className="break-words py-0.5">
                      {nome}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <Button asChild variant="outline" className="h-11">
            <Link href={`${base}/cardapio`}>{cardapio.indisponiveis.length > 0 ? "Reativar no Cardápio" : "Abrir o Cardápio"}</Link>
          </Button>
        </div>
      </div>
    </Panel>
  );

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-4">
        <PageHeader
          title="Visão geral"
          description={<span suppressHydrationWarning>{dataPorExtenso()}</span>}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <LinkDoCardapio lojaSlug={lojaSlug} />
              <Button asChild className="h-11">
                <Link href={`${base}/pedidos`}>
                  <ClipboardList /> Ver fila de pedidos
                </Link>
              </Button>
            </div>
          }
        />

        {turno({
          vendasHoje: {
            valor: formatMoney(hoje.atual.faturamento),
            nota: `${hoje.atual.pedidos} ${hoje.atual.pedidos === 1 ? "pedido pago" : "pedidos pagos"}`,
            href: `${base}/relatorios`,
          },
          substituto: lojaNova ? primeirosPassos : undefined,
          children: vendas,
          depois: operacao,
        })}

        {maisFraco && (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-admin-muted-foreground">
            <Lightbulb className="size-4 shrink-0" />
            <span className="min-w-0">
              {nomeDia[maisFraco.dia] ?? maisFraco.dia} foi o dia mais fraco da semana ({formatMoney(maisFraco.total)}).
            </span>
            <Link href={`${base}/promocoes`} className="inline-flex min-h-11 items-center font-bold text-admin-foreground underline">
              Criar promoção
            </Link>
          </p>
        )}
        {periodo}
      </div>
    </AppShell>
  );
}

function formatMinutos(min: number): string {
  if (min < 1) return "menos de 1 min";
  if (min < 60) return `${min} min`;
  const horas = Math.floor(min / 60);
  if (horas < 24) {
    const resto = min % 60;
    return resto > 0 ? `${horas}h${resto}min` : `${horas}h`;
  }
  // pedido parado há mais de um dia normalmente é um pedido "esquecido" (ex:
  // nunca foi finalizado/cancelado) — "Nh Nmin" vira ilegível nesse caso, dias
  // comunica melhor que algo provavelmente precisa de atenção.
  const dias = Math.floor(horas / 24);
  return `${dias} dia${dias > 1 ? "s" : ""}`;
}
