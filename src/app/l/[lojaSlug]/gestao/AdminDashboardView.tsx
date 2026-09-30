"use client";

// Visual novo (portado do protótipo Lovable "MesaViva", ver CLAUDE.md) —
// substitui o antigo layout em PhoneShell. Props inalteradas: continua
// recebendo dado real via AdminDashboardSupabase, ou mock via
// AdminDashboardMock, sem precisar mexer nesses dois wrappers.
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Banknote,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  Hand,
  Link2,
  PackageCheck,
  ReceiptText,
  Repeat,
  ShoppingBag,
  UserPlus,
  Users,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import {
  KpiCard,
  PageHeader,
  Panel,
  PanelHeader,
  Segmented,
} from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { formatMoney } from "@/lib/format";
import type { DashboardStats, PeriodoFiltro } from "@/lib/data/dashboard";

const periodos: { id: PeriodoFiltro; label: string; segmentado: string }[] = [
  { id: "hoje", label: "Hoje", segmentado: "Hoje" },
  { id: "7dias", label: "7 dias", segmentado: "Últimos 7 dias" },
  { id: "30dias", label: "30 dias", segmentado: "Últimos 30 dias" },
];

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
    <Panel className="overflow-hidden border-admin-primary/20">
      <div className="grid gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-md bg-admin-primary-soft text-admin-primary">
            <Link2 />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-extrabold">Link do seu cardápio</p>
            <p className="truncate text-sm text-admin-muted-foreground">
              {origem ? url.replace(/^https?:\/\//, "") : caminho}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" className="h-11" onClick={copiar}>
            {copiado ? <Check /> : <Copy />}
            {copiado ? "Copiado" : "Copiar"}
          </Button>
          <Button asChild className="h-11">
            <a href={caminho} target="_blank" rel="noreferrer">
              Abrir <ExternalLink />
            </a>
          </Button>
        </div>
      </div>
    </Panel>
  );
}

export function AdminDashboardView({
  nomeLoja,
  aberto,
  foraDoHorario,
  onToggleAberto,
  stats,
}: {
  nomeLoja: string;
  aberto: boolean;
  foraDoHorario?: boolean;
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

  const vendasChart = stats.vendas7Dias.map((v) => ({
    dia: v.dia,
    total: v.total,
  }));

  return (
    <AppShell
      lojaSlug={lojaSlug}
      nomeLoja={nomeLoja}
      aberto={aberto}
      foraDoHorario={foraDoHorario}
      onToggleAberto={onToggleAberto}
    >
      <div className="space-y-6">
        <PageHeader
          title={`Bom trabalho, ${nomeLoja}`}
          titleIcon={<Hand className="size-6 text-admin-warning" />}
          description="O essencial da sua operação no período selecionado."
          action={
            <Segmented
              items={periodos.map((p) => p.segmentado)}
              value={segmentoAtual}
              onChange={(v) =>
                setPeriodo(periodos.find((p) => p.segmentado === v)!.id)
              }
            />
          }
        />

        <LinkDoCardapio lojaSlug={lojaSlug} />

        {stats.pedidosEmAberto.quantidade > 0 && (
          <Link
            href={`/l/${lojaSlug}/gestao/pedidos`}
            className="block rounded-lg bg-admin-warning-soft px-4 py-3.5 text-admin-warning-foreground transition-opacity hover:opacity-90"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold">
                {stats.pedidosEmAberto.quantidade} pedido
                {stats.pedidosEmAberto.quantidade > 1 ? "s" : ""} em preparo
                agora
              </span>
              <span className="text-xs font-bold underline">Abrir fila</span>
            </div>
            <div className="mt-1 text-xs font-semibold">
              {formatMoney(stats.pedidosEmAberto.valorTotal)} no total
              {stats.pedidosEmAberto.maisAntigoMinutos !== null && (
                <>
                  {" "}
                  · o mais antigo espera há{" "}
                  {formatMinutos(stats.pedidosEmAberto.maisAntigoMinutos)}
                </>
              )}
            </div>
          </Link>
        )}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Pedidos no período"
            value={String(atual.pedidos)}
            change={change(atual.pedidos, anterior.pedidos)}
            caption={
              atual.ifood && atual.ifood.pedidos > 0
                ? `vs. anterior · ${atual.ifood.pedidos} via iFood`
                : "vs. período anterior"
            }
            icon={<ShoppingBag />}
          />
          <KpiCard
            label="Receita no período"
            value={formatMoney(atual.faturamento)}
            change={change(atual.faturamento, anterior.faturamento)}
            caption={
              atual.ifood && atual.ifood.pedidos > 0
                ? `vs. anterior · ${formatMoney(atual.ifood.faturamento)} via iFood`
                : "vs. período anterior"
            }
            icon={<Banknote />}
          />
          <KpiCard
            label="Ticket médio"
            value={formatMoney(atual.ticketMedio)}
            caption="no período"
            icon={<ReceiptText />}
          />
          <KpiCard
            label="Mais vendido"
            value={atual.produtoMaisVendido ?? "Nenhuma venda"}
            caption="no período"
            icon={<ShoppingBag />}
          />
        </div>

        <Panel>
          <PanelHeader
            title="Vendas nos últimos 7 dias"
            description="Faturamento diário (só pedidos pagos)"
          />
          <div className="h-72 p-4 sm:p-5">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={vendasChart}
                margin={{ top: 10, right: 5, left: -20, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      stopColor="var(--admin-primary)"
                      stopOpacity={0.18}
                    />
                    <stop
                      offset="100%"
                      stopColor="var(--admin-primary)"
                      stopOpacity={0}
                    />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  vertical={false}
                  stroke="var(--admin-border)"
                  strokeDasharray="3 3"
                />
                <XAxis
                  dataKey="dia"
                  tickLine={false}
                  axisLine={false}
                  fontSize={12}
                />
                <YAxis tickLine={false} axisLine={false} fontSize={11} />
                <Tooltip
                  formatter={(v) => [formatMoney(Number(v)), ""]}
                  contentStyle={{
                    borderRadius: 6,
                    border: "1px solid var(--admin-border)",
                    boxShadow: "none",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="total"
                  stroke="var(--admin-primary)"
                  fill="url(#salesFill)"
                  strokeWidth={2.5}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title="Clientes"
            description="Quem já comprou na sua loja"
            action={
              <Button variant="ghost" size="sm" asChild>
                <Link href={`/l/${lojaSlug}/gestao/clientes`}>
                  Ver clientes <ChevronRight />
                </Link>
              </Button>
            }
          />
          <div className="grid gap-4 p-4 sm:grid-cols-3 sm:p-5">
            <KpiCard label="Clientes" value={String(stats.clientes.total)} caption="com pelo menos 1 pedido" icon={<Users />} />
            <KpiCard label="Novos" value={String(stats.clientes.novos30Dias)} caption="primeiro pedido nos últimos 30 dias" icon={<UserPlus />} />
            <KpiCard label="Recorrentes" value={String(stats.clientes.recorrentes)} caption="2 pedidos ou mais" icon={<Repeat />} />
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title="Estoque do cardápio"
            description="Disponibilidade dos produtos hoje"
            action={
              <Button variant="ghost" size="sm" asChild>
                <Link href={`/l/${lojaSlug}/gestao/cardapio`}>
                  Ver cardápio <ChevronRight />
                </Link>
              </Button>
            }
          />
          <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
            <KpiCard
              label="Disponíveis hoje"
              value={`${stats.cardapio.disponiveisHoje} de ${stats.cardapio.ativos}`}
              caption="produtos ativos no cardápio"
              icon={<PackageCheck />}
            />
            <div className="rounded-lg border border-admin-border p-4 text-sm">
              <p className="font-medium text-admin-muted-foreground">Em falta hoje</p>
              <p className="mt-2 font-semibold">
                {stats.cardapio.indisponiveis.length > 0
                  ? stats.cardapio.indisponiveis.join(", ")
                  : "Nenhum produto em falta"}
              </p>
            </div>
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title="Pedidos"
            description="Fila de produção da loja"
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
              ? `${stats.pedidosEmAberto.quantidade} pedido(s) em preparo agora.`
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
