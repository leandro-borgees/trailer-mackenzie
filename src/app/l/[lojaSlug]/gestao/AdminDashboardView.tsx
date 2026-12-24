"use client";

// Início: o que fazer agora e como foi o dia. Só mostra o que dá pra calcular com
// dado real. Comparação por período, canal e datas ficam em Relatórios (/gestao/desempenho).
// Dado real via AdminDashboardSupabase, mock via AdminDashboardMock.
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Copy, ExternalLink, Lightbulb } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader, Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { useToast } from "@/components/ui/toast/toast-context";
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
  /** ocupa o lugar dos indicadores (loja sem vendas) */
  substituto?: ReactNode;
  /** título e ações da página, na linha da faixa da operação */
  cabecalho: ReactNode;
  /** falhas de canal e de repasse, no topo */
  alertas?: ReactNode;
}

export function AdminDashboardView({
  nomeLoja,
  stats,
  turno,
  alertas,
}: {
  alertas?: ReactNode;
  nomeLoja: string;
  stats: DashboardStats;
  /** visão do turno: Agora e "Antes do pico" */
  turno: (encaixes: EncaixesDoTurno) => ReactNode;
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const base = `/l/${lojaSlug}/gestao`;
  // dias que já fecharam, pra apontar o mais fraco
  const diasAnteriores = stats.vendas7Dias.slice(0, -1);

  const { pedidosEmAberto } = stats;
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

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-4">

        {turno({
          cabecalho: (
            <div className="min-w-0 flex-1">
              <PageHeader
                title="Visão geral"
                description={<span suppressHydrationWarning>{dataPorExtenso()}</span>}
                action={<LinkDoCardapio lojaSlug={lojaSlug} />}
              />
            </div>
          ),
          substituto: lojaNova ? primeirosPassos : undefined,
          alertas,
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
      </div>
    </AppShell>
  );
}
