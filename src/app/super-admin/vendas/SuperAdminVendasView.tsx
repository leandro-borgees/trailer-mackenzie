"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { AdminLogoutButton } from "@/components/ui/AdminLogoutButton";
import { EmptyState, Indicadores, PageHeader, Panel, SearchBox, Segmented } from "@/components/admin/teifood/shared";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { ResumoLoja } from "@/lib/data/super-admin-vendas";
import { SuperAdminShell } from "../SuperAdminShell";

const PERIODOS = ["7 dias", "30 dias", "90 dias"] as const;
const DIAS_DO_PERIODO: Record<(typeof PERIODOS)[number], number> = { "7 dias": 7, "30 dias": 30, "90 dias": 90 };

const COLUNAS = "gap-x-4 gap-y-1 px-4 sm:px-5 md:grid-cols-[minmax(0,1.6fr)_7rem_9rem_9rem_1.5rem]";

export function SuperAdminVendasView({ resumoInicial, diasInicial }: { resumoInicial: ResumoLoja[]; diasInicial: number }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const periodoInicial = (Object.entries(DIAS_DO_PERIODO).find(([, d]) => d === diasInicial)?.[0] as (typeof PERIODOS)[number]) ?? "30 dias";
  const [periodo, setPeriodo] = useState<(typeof PERIODOS)[number]>(periodoInicial);
  const [busca, setBusca] = useState("");

  function trocarPeriodo(novo: (typeof PERIODOS)[number]) {
    setPeriodo(novo);
    const params = new URLSearchParams(searchParams.toString());
    params.set("dias", String(DIAS_DO_PERIODO[novo]));
    router.push(`/super-admin/vendas?${params.toString()}`);
  }

  const lojas = resumoInicial;
  const totalPedidos = lojas.reduce((s, l) => s + l.pedidos, 0);
  const totalFaturamento = lojas.reduce((s, l) => s + l.faturamento, 0);
  const lojasComVenda = lojas.filter((l) => l.pedidos > 0).length;

  const termo = busca.trim().toLowerCase();
  const visiveis = lojas.filter((l) => `${l.nome} ${l.slug}`.toLowerCase().includes(termo));

  return (
    <SuperAdminShell ativa="vendas" acao={<AdminLogoutButton />}>
      <PageHeader title="Vendas por loja" description="Toque numa loja pra ver o detalhe: venda por dia, total do mês e o que mais vende." />
      <Indicadores
        itens={[
          { rotulo: "Lojas com venda", valor: `${lojasComVenda}/${lojas.length}` },
          { rotulo: "Pedidos", valor: totalPedidos },
          { rotulo: "Faturamento", valor: formatMoney(totalFaturamento) },
        ]}
      />
      <div className="flex flex-wrap items-center gap-2.5">
        <SearchBox placeholder="Buscar loja" value={busca} onChange={setBusca} className="sm:w-auto sm:flex-1 [&_input]:h-11" />
        <Segmented items={[...PERIODOS]} value={periodo} onChange={(v) => trocarPeriodo(v as (typeof PERIODOS)[number])} />
      </div>
      <Panel className="overflow-hidden">
        {visiveis.length === 0 ? (
          <EmptyState illustration="chart" title={lojas.length === 0 ? "Nenhuma loja cadastrada ainda." : "Nenhuma loja encontrada com essa busca."} />
        ) : (
          <>
            <div aria-hidden className={cn(COLUNAS, "hidden bg-admin-muted py-3 text-xs font-bold uppercase tracking-wide text-admin-muted-foreground md:grid")}>
              <span>Loja</span>
              <span className="text-right">Pedidos</span>
              <span className="text-right">Faturamento</span>
              <span className="text-right">Ticket médio</span>
              <span />
            </div>
            <ul className="divide-y divide-admin-border">
              {visiveis.map((loja) => (
                <li key={loja.lojaId}>
                  <Link
                    href={`/super-admin/vendas/${loja.slug}?dias=${DIAS_DO_PERIODO[periodo]}`}
                    className={cn(COLUNAS, "flex flex-wrap items-center gap-y-1.5 py-3.5 no-underline hover:bg-admin-muted md:grid")}
                  >
                    <div className="min-w-0 basis-full">
                      <p className="flex items-center gap-2 truncate font-extrabold text-admin-foreground">
                        {loja.nome}
                        {!loja.ativa && <span className="shrink-0 rounded-md bg-admin-muted px-1.5 py-0.5 text-xs font-bold text-admin-muted-foreground">Desativada</span>}
                      </p>
                      <p className="truncate text-xs text-admin-muted-foreground">/l/{loja.slug}</p>
                    </div>
                    <span className="text-sm font-bold tabular-nums text-admin-muted-foreground md:text-right md:text-admin-foreground">{loja.pedidos} pedidos</span>
                    <span className="text-sm font-extrabold tabular-nums md:text-right">{formatMoney(loja.faturamento)}</span>
                    <span className="text-sm font-semibold tabular-nums text-admin-muted-foreground md:text-right">{formatMoney(loja.ticketMedio)}</span>
                    <ChevronRight className="hidden size-5 shrink-0 text-admin-muted-foreground md:block md:justify-self-end" />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
    </SuperAdminShell>
  );
}
