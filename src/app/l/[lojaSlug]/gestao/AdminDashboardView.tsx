"use client";

// Início: o que fazer agora e como foi o dia. Só mostra o que dá pra calcular com
// dado real. Comparação por período, canal e datas ficam em Relatórios (/gestao/desempenho).
// Dado real via AdminDashboardSupabase, mock via AdminDashboardMock.
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import Link from "next/link";
import { useGestao } from "@/components/admin/mesaviva/gestao-context";
import { cn } from "@/lib/cn";
import { ArrowRight, Check, Copy, ExternalLink, Lightbulb, Plus } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { CartaoAppPainel } from "@/components/app/CartaoAppPainel";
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

function saudacao(): string {
  const hora = Number(new Intl.DateTimeFormat("en-GB", { timeZone: FUSO, hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  return hora < 12 ? "Bom dia." : hora < 18 ? "Boa tarde." : "Boa noite.";
}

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
  configurado,
}: {
  alertas?: ReactNode;
  /** o que a loja já preencheu */
  configurado?: { cardapio: boolean; horario: boolean; endereco: boolean };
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
  const recebePagamento = useGestao()?.recebePagamento ?? true;
  const passos: { rotulo: string; href: string; feito: boolean }[] = [
    { rotulo: "Monte o cardápio", href: `${base}/cardapio`, feito: !!configurado?.cardapio },
    { rotulo: "Defina o horário", href: `${base}/loja`, feito: !!configurado?.horario },
    { rotulo: "Informe o endereço", href: `${base}/loja`, feito: !!configurado?.endereco },
    { rotulo: "Conecte o pagamento", href: `${base}/pagamentos`, feito: recebePagamento },
  ];
  const feitos = passos.filter((p) => p.feito).length;
  const incompleta = !!configurado && feitos < passos.length;

  const primeirosPassos = (
    <Panel>
      <PanelHeader
        title="Primeiros passos"
        description={feitos < passos.length ? `${feitos} de ${passos.length} prontos. Falta o que está sem marca.` : "Tudo pronto. Compartilhe o link do cardápio para receber o primeiro pedido."}
      />
      <ol className="grid gap-px overflow-hidden rounded-b-xl bg-admin-border sm:grid-cols-2 xl:grid-cols-4">
        {passos.map((p, n) => (
          <li key={p.rotulo} className="bg-admin-card">
            <Link href={p.href} className="flex min-h-14 items-center gap-3 p-4 hover:bg-admin-muted">
              <span aria-hidden className={cn("grid size-7 shrink-0 place-items-center rounded-full text-sm font-extrabold", p.feito ? "bg-sit-pronto-suave text-sit-pronto" : "bg-admin-muted text-admin-muted-foreground")}>
                {p.feito ? <Check className="size-4" /> : n + 1}
              </span>
              <span className={cn("min-w-0 flex-1 text-sm", p.feito ? "font-semibold text-admin-muted-foreground" : "font-extrabold")}>
                {p.rotulo}
                <span className="sr-only">{p.feito ? ", pronto" : ", pendente"}</span>
              </span>
              <ArrowRight aria-hidden className="size-4 shrink-0" />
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
                title={saudacao()}
                description={<span suppressHydrationWarning className="inline-block first-letter:uppercase">{dataPorExtenso()}</span>}
                action={
                  <div className="flex flex-wrap items-center gap-2">
                    <LinkDoCardapio lojaSlug={lojaSlug} />
                    <Button asChild variant="aceitar" className="h-11 rounded-full px-5">
                      <Link href={`${base}/caixa`}>
                        <Plus /> Novo pedido no balcão
                      </Link>
                    </Button>
                  </div>
                }
              />
            </div>
          ),
          substituto: lojaNova ? primeirosPassos : undefined,
          alertas,
        })}

        <CartaoAppPainel />

        {/* loja que já vende mas ficou com passo pendente */}
        {!lojaNova && incompleta && primeirosPassos}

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
