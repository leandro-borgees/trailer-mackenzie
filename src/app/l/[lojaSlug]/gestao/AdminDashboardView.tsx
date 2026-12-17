"use client";

// Início — redesign "Balcão Vivo" (2026-10-01), portado do dashboard-page do
// protótipo Lovable "Restaurant Hub". Só mostra o que dá pra calcular com dado
// real (DashboardStats): o protótipo tinha meta do dia, estoque restante e
// projeção, que não existem no banco — ficaram de fora de propósito.
// Props inalteradas: dado real via AdminDashboardSupabase, mock via AdminDashboardMock.
import { useParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Check,
  ChevronRight,
  Clock3,
  Copy,
  ExternalLink,
  Lightbulb,
  Link2,
  MoonStar,
  PackageCheck,
  ReceiptText,
  Repeat,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { EmptyState, Panel, PanelHeader, Segmented } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/format";
import type { DashboardStats, PeriodoFiltro } from "@/lib/data/dashboard";

const periodos: { id: PeriodoFiltro; segmentado: string }[] = [
  { id: "hoje", segmentado: "Hoje" },
  { id: "7dias", segmentado: "Últimos 7 dias" },
  { id: "30dias", segmentado: "Últimos 30 dias" },
];

// pedido em preparo há mais que isso merece atenção (não existe tempo de
// preparo por pedido aqui; a tela de Pedidos usa a previsão real de cada um)
const LIMITE_ATENCAO_MIN = 30;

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

function saudacao(): string {
  const hora = Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hourCycle: "h23", timeZone: FUSO }).format(new Date()));
  if (hora < 12) return "Bom dia";
  if (hora < 18) return "Boa tarde";
  return "Boa noite";
}

function dataPorExtenso(): string {
  return new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: FUSO }).format(new Date());
}

/** Variação percentual em texto, ou null quando a base é zero. */
function variacao(atual: number, anterior: number): { texto: string; positiva: boolean } | null {
  if (anterior === 0) return atual > 0 ? { texto: "novo", positiva: true } : null;
  const pct = Math.round(((atual - anterior) / anterior) * 100);
  return { texto: pct === 0 ? "0%" : `${pct > 0 ? "+" : ""}${pct}%`, positiva: pct >= 0 };
}

/** Link público do cardápio da loja, pronto pra copiar e mandar aos clientes. */
function LinkDoCardapio({ lojaSlug }: { lojaSlug: string }) {
  const [origem, setOrigem] = useState("");
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    // origem só existe no navegador; ler no useState causaria erro de hidratação.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrigem(window.location.origin);
  }, []);

  const caminho = `/l/${lojaSlug}`;
  const url = `${origem}${caminho}`;

  async function copiar() {
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 1500);
    } catch {
      // sem permissão de área de transferência: o link continua visível na tela.
    }
  }

  return (
    <div className="flex items-center gap-2 rounded-xl border border-admin-border bg-admin-card p-1.5 pl-3 shadow-[0_1px_2px_oklch(0.22_0.018_25/6%)]">
      <Link2 className="size-4 shrink-0 text-admin-primary" />
      <span className="min-w-0 truncate text-sm font-semibold text-admin-muted-foreground">
        {origem ? url.replace(/^https?:\/\//, "") : caminho}
      </span>
      <Button variant="ghost" size="icon" className="size-10" aria-label="Copiar link do cardápio" onClick={copiar}>
        {copiado ? <Check className="text-admin-success" /> : <Copy />}
      </Button>
      <Button asChild size="icon" className="size-10" aria-label="Abrir cardápio">
        <a href={caminho} target="_blank" rel="noreferrer">
          <ExternalLink />
        </a>
      </Button>
    </div>
  );
}

interface Alerta {
  chave: string;
  tom: "perigo" | "marca" | "atencao";
  icon: typeof Clock3;
  titulo: string;
  texto: string;
  acao: ReactNode;
}

function LinhaAlerta({ a }: { a: Alerta }) {
  return (
    <li
      className={cn(
        "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border p-3",
        a.tom === "perigo" && "border-admin-destructive/30 bg-admin-destructive-soft",
        a.tom === "marca" && "border-admin-primary/25 bg-admin-primary-soft",
        a.tom === "atencao" && "border-admin-warning/30 bg-admin-warning-soft",
      )}
    >
      <a.icon
        className={cn(
          "size-5",
          a.tom === "perigo" && "text-admin-destructive",
          a.tom === "marca" && "text-admin-primary",
          a.tom === "atencao" && "text-admin-warning-foreground",
        )}
      />
      <div className="min-w-0">
        <p className="text-sm font-extrabold">{a.titulo}</p>
        <p className="text-xs text-admin-muted-foreground">{a.texto}</p>
      </div>
      {a.acao}
    </li>
  );
}

export function AdminDashboardView({
  nomeLoja,
  aberto,
  foraDoHorario,
  onToggleAberto,
  stats,
  topo,
}: {
  /** visão do turno: indicadores e "Antes do pico", acima do resto */
  topo?: ReactNode;
  nomeLoja: string;
  aberto: boolean;
  foraDoHorario?: boolean;
  onToggleAberto: () => void;
  stats: DashboardStats;
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const base = `/l/${lojaSlug}/gestao`;
  const [periodo, setPeriodo] = useState<PeriodoFiltro>("hoje");
  const { atual, anterior } = stats.periodos[periodo];
  const hoje = stats.periodos.hoje;
  const segmentoAtual = periodos.find((p) => p.id === periodo)!.segmentado;

  // hoje contra ontem e contra a média dos 6 dias anteriores (inclui dias sem venda)
  const diasAnteriores = stats.vendas7Dias.slice(0, -1);
  const mediaAnteriores = diasAnteriores.length ? diasAnteriores.reduce((s, d) => s + d.total, 0) / diasAnteriores.length : 0;
  const vsOntem = variacao(hoje.atual.faturamento, hoje.anterior.faturamento);
  const vsMedia = variacao(hoje.atual.faturamento, mediaAnteriores);

  const { pedidosEmAberto, cardapio } = stats;
  const demora = pedidosEmAberto.maisAntigoMinutos !== null && pedidosEmAberto.maisAntigoMinutos >= LIMITE_ATENCAO_MIN;

  const alertas: Alerta[] = [];
  if (!aberto) {
    alertas.push({
      chave: "fechada",
      tom: "atencao",
      icon: MoonStar,
      titulo: "Loja fechada",
      texto: "O cardápio mostra “fechado agora” e não aceita pedidos.",
      acao: (
        <Button size="sm" className="h-10" onClick={onToggleAberto}>
          Abrir
        </Button>
      ),
    });
  } else if (foraDoHorario) {
    alertas.push({
      chave: "fora-horario",
      tom: "atencao",
      icon: MoonStar,
      titulo: "Loja aberta fora do horário",
      texto: "A chave está ligada, mas o horário cadastrado já passou.",
      acao: (
        <Button asChild size="sm" variant="outline" className="h-10">
          <Link href={`${base}/loja`}>Ver horário</Link>
        </Button>
      ),
    });
  }
  if (pedidosEmAberto.quantidade > 0) {
    alertas.push({
      chave: "fila",
      tom: demora ? "perigo" : "marca",
      icon: demora ? Clock3 : PackageCheck,
      titulo: `${pedidosEmAberto.quantidade} ${pedidosEmAberto.quantidade === 1 ? "pedido em preparo" : "pedidos em preparo"}`,
      texto: `${formatMoney(pedidosEmAberto.valorTotal)} no total${
        pedidosEmAberto.maisAntigoMinutos !== null ? ` · o mais antigo espera há ${formatMinutos(pedidosEmAberto.maisAntigoMinutos)}` : ""
      }`,
      acao: (
        <Button asChild size="sm" variant={demora ? "default" : "outline"} className="h-10">
          <Link href={`${base}/pedidos`}>Ver fila</Link>
        </Button>
      ),
    });
  }
  if (cardapio.indisponiveis.length > 0) {
    const lista = cardapio.indisponiveis;
    alertas.push({
      chave: "em-falta",
      tom: "atencao",
      icon: AlertTriangle,
      titulo: `${lista.length} ${lista.length === 1 ? "produto em falta hoje" : "produtos em falta hoje"}`,
      texto: lista.length > 3 ? `${lista.slice(0, 3).join(", ")} e mais ${lista.length - 3}` : lista.join(", "),
      acao: (
        <Button asChild size="sm" variant="outline" className="h-10">
          <Link href={`${base}/cardapio`}>Ver cardápio</Link>
        </Button>
      ),
    });
  }

  const vendasChart = stats.vendas7Dias.map((v, i, todos) => ({ dia: v.dia, total: v.total, hoje: i === todos.length - 1 }));

  // dia mais fraco da semana (entre os que já fecharam), pra sugerir uma promoção
  const diasFechados = stats.vendas7Dias.slice(0, -1);
  const temVendaNaSemana = diasFechados.some((d) => d.total > 0);
  const maisFraco = temVendaNaSemana ? diasFechados.reduce((min, d) => (d.total < min.total ? d : min)) : null;

  const semVendas = stats.periodos["30dias"].atual.pedidos === 0;
  const passos: [string, string, string][] = [
    ["01", "Monte o cardápio", `${base}/cardapio`],
    ["02", "Defina o horário", `${base}/loja`],
    ["03", "Conecte o pagamento", `${base}/pagamentos`],
    ["04", "Compartilhe seu link", base],
  ];

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja} aberto={aberto} foraDoHorario={foraDoHorario} onToggleAberto={onToggleAberto}>
      <div className="space-y-6">
        <header className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <div className="min-w-0">
            <p suppressHydrationWarning className="text-xs font-extrabold uppercase tracking-[0.08em] text-admin-primary">
              {dataPorExtenso()}
            </p>
            <h1 suppressHydrationWarning className="mt-2 text-3xl font-extrabold leading-tight sm:text-5xl">
              {saudacao()}, {nomeLoja}.
            </h1>
            <p className="mt-2 text-admin-muted-foreground sm:text-lg">
              {alertas.length
                ? `${alertas.length} ${alertas.length === 1 ? "coisa precisa" : "coisas precisam"} de você agora.`
                : "Tudo em dia por aqui."}
            </p>
          </div>
          <LinkDoCardapio lojaSlug={lojaSlug} />
        </header>

        {topo}

        {semVendas ? (
          <Panel className="p-6 sm:p-8">
            <p className="text-xs font-extrabold uppercase tracking-[0.08em] text-admin-primary">Primeiros passos</p>
            <h2 className="mt-2 text-2xl font-extrabold">Sua loja está quase pronta para vender.</h2>
            <p className="mt-1 text-sm text-admin-muted-foreground">Quando entrar o primeiro pedido, o resumo do dia aparece aqui.</p>
            <div className="mt-6 grid gap-px overflow-hidden rounded-xl border border-admin-border bg-admin-border sm:grid-cols-4">
              {passos.map(([n, rotulo, href]) => (
                <Link key={n} href={href} className="bg-admin-card p-5 hover:bg-admin-muted/40">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-extrabold text-admin-muted-foreground">{n}</span>
                    <ArrowRight className="size-4 text-admin-primary" />
                  </div>
                  <p className="mt-8 font-extrabold">{rotulo}</p>
                </Link>
              ))}
            </div>
          </Panel>
        ) : (
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
            <section className="rounded-2xl border border-admin-primary/20 bg-admin-primary-soft/60 p-6 sm:p-7">
              <p className="text-xs font-extrabold uppercase tracking-[0.08em] text-admin-primary">Hoje</p>
              <p className="mt-3 text-5xl font-extrabold tabular-nums tracking-tight">{formatMoney(hoje.atual.faturamento)}</p>
              <p className="mt-1 font-semibold text-admin-muted-foreground">
                {hoje.atual.pedidos} {hoje.atual.pedidos === 1 ? "pedido" : "pedidos"}
                {hoje.atual.pedidos > 0 && <> · ticket médio {formatMoney(hoje.atual.ticketMedio)}</>}
              </p>
              <div className="mt-5 flex flex-wrap gap-2 text-sm">
                {[
                  { rotulo: "ontem", v: vsOntem },
                  { rotulo: "média dos últimos 6 dias", v: vsMedia },
                ].map(({ rotulo, v }) =>
                  v ? (
                    <span
                      key={rotulo}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full bg-admin-card px-3 py-1.5 font-bold",
                        v.positiva ? "text-admin-success" : "text-admin-destructive",
                      )}
                    >
                      {v.positiva ? <TrendingUp className="size-4" /> : <TrendingDown className="size-4" />}
                      {v.texto} vs. {rotulo}
                    </span>
                  ) : null,
                )}
                {hoje.atual.ifood && hoje.atual.ifood.pedidos > 0 && (
                  <span className="rounded-full bg-admin-card px-3 py-1.5 font-bold">
                    {hoje.atual.ifood.pedidos} via iFood · {formatMoney(hoje.atual.ifood.faturamento)}
                  </span>
                )}
              </div>
            </section>

            <Panel>
              <PanelHeader eyebrow="Agora" title="Precisa de você" />
              {alertas.length ? (
                <ul className="space-y-2 p-4 pt-2">
                  {alertas.map((a) => (
                    <LinhaAlerta key={a.chave} a={a} />
                  ))}
                </ul>
              ) : (
                <EmptyState illustration="grill" title="Tudo em dia" description="Nenhum pedido esperando, nada em falta. Aproveite o respiro." />
              )}
            </Panel>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-extrabold uppercase tracking-[0.08em] text-admin-muted-foreground">Resumo do período</p>
          <Segmented
            items={periodos.map((p) => p.segmentado)}
            value={segmentoAtual}
            onChange={(v) => setPeriodo(periodos.find((p) => p.segmentado === v)!.id)}
          />
        </div>

        <div className="grid gap-px overflow-hidden rounded-2xl border border-admin-border bg-admin-border sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              rotulo: "Pedidos",
              valor: String(atual.pedidos),
              v: variacao(atual.pedidos, anterior.pedidos),
              nota: atual.ifood && atual.ifood.pedidos > 0 ? `${atual.ifood.pedidos} via iFood` : "vs. período anterior",
              icon: ShoppingBag,
            },
            {
              rotulo: "Receita",
              valor: formatMoney(atual.faturamento),
              v: variacao(atual.faturamento, anterior.faturamento),
              nota: atual.ifood && atual.ifood.pedidos > 0 ? `${formatMoney(atual.ifood.faturamento)} via iFood` : "vs. período anterior",
              icon: Banknote,
            },
            { rotulo: "Ticket médio", valor: formatMoney(atual.ticketMedio), v: variacao(atual.ticketMedio, anterior.ticketMedio), nota: "vs. período anterior", icon: ReceiptText },
            { rotulo: "Mais vendido", valor: atual.produtoMaisVendido ?? "Nenhuma venda", v: null, nota: "no período", icon: ShoppingBag },
          ].map((k) => (
            <div key={k.rotulo} className="bg-admin-card p-5">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-bold text-admin-muted-foreground">{k.rotulo}</p>
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-admin-primary-soft text-admin-primary">
                  <k.icon className="size-4" />
                </span>
              </div>
              <p className={cn("mt-3 font-extrabold tabular-nums", k.rotulo === "Mais vendido" ? "line-clamp-2 text-xl leading-tight" : "text-3xl")}>
                {k.valor}
              </p>
              <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-xs text-admin-muted-foreground">
                {k.v && (
                  <b className={cn("font-extrabold", k.v.positiva ? "text-admin-success" : "text-admin-destructive")}>{k.v.texto}</b>
                )}
                {k.nota}
              </p>
            </div>
          ))}
        </div>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Panel>
            <PanelHeader
              eyebrow="Ritmo da semana"
              title="Vendas nos últimos 7 dias"
              description="Faturamento por dia (só pedidos pagos). Hoje em destaque."
            />
            <div className="h-72 px-2 pb-4 sm:px-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={vendasChart} margin={{ top: 16, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--admin-border)" strokeDasharray="3 3" />
                  <XAxis dataKey="dia" tickLine={false} axisLine={false} fontSize={12} />
                  <YAxis tickLine={false} axisLine={false} fontSize={11} />
                  <Tooltip
                    cursor={{ fill: "var(--admin-muted)" }}
                    formatter={(v) => [formatMoney(Number(v)), "Faturamento"]}
                    contentStyle={{ borderRadius: 12, border: "1px solid var(--admin-border)", boxShadow: "none" }}
                  />
                  <Bar dataKey="total" radius={[6, 6, 0, 0]} maxBarSize={44}>
                    {vendasChart.map((d) => (
                      <Cell key={d.dia + String(d.hoje)} fill="var(--admin-primary)" fillOpacity={d.hoje ? 1 : 0.35} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <div className="space-y-6">
            <Panel>
              <PanelHeader
                title="Clientes"
                action={
                  <Button variant="ghost" size="sm" asChild>
                    <Link href={`${base}/clientes`}>
                      Ver <ChevronRight />
                    </Link>
                  </Button>
                }
              />
              <div className="grid grid-cols-3 gap-px overflow-hidden rounded-b-xl border-t border-admin-border bg-admin-border">
                {[
                  { rotulo: "Total", valor: stats.clientes.total, icon: Users },
                  { rotulo: "Novos (30 d)", valor: stats.clientes.novos30Dias, icon: UserPlus },
                  { rotulo: "Recorrentes", valor: stats.clientes.recorrentes, icon: Repeat },
                ].map((c) => (
                  <div key={c.rotulo} className="bg-admin-card p-4">
                    <c.icon className="size-4 text-admin-primary" />
                    <p className="mt-2 text-3xl font-extrabold tabular-nums">{c.valor}</p>
                    <p className="text-xs font-bold text-admin-muted-foreground">{c.rotulo}</p>
                  </div>
                ))}
              </div>
            </Panel>
            <Panel>
              <PanelHeader
                title="Cardápio de hoje"
                action={
                  <Button variant="ghost" size="sm" asChild>
                    <Link href={`${base}/cardapio`}>
                      Ver <ChevronRight />
                    </Link>
                  </Button>
                }
              />
              <div className="px-5 pb-5">
                <p className="text-3xl font-extrabold tabular-nums">
                  {cardapio.disponiveisHoje} <span className="text-base font-bold text-admin-muted-foreground">de {cardapio.ativos} disponíveis</span>
                </p>
                <p className="mt-2 text-sm text-admin-muted-foreground">
                  {cardapio.indisponiveis.length > 0 ? `Em falta: ${cardapio.indisponiveis.join(", ")}` : "Nenhum produto em falta."}
                </p>
              </div>
            </Panel>
          </div>
        </div>

        {maisFraco && (
          <section className="flex flex-col gap-4 rounded-2xl bg-admin-ink p-6 text-admin-ink-foreground sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <Lightbulb className="mt-0.5 size-5 shrink-0 text-admin-warning" />
              <div>
                <p className="font-extrabold">Próximo passo sugerido</p>
                <p className="text-sm text-admin-ink-muted">
                  {nomeDia[maisFraco.dia] ?? maisFraco.dia} foi o dia mais fraco da semana ({formatMoney(maisFraco.total)}). Uma promoção pontual
                  nesse dia pode ajudar.
                </p>
              </div>
            </div>
            <Button asChild className="h-11 shrink-0 bg-admin-ink-foreground text-admin-ink hover:bg-admin-ink-foreground/90">
              <Link href={`${base}/promocoes`}>Criar promoção</Link>
            </Button>
          </section>
        )}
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
