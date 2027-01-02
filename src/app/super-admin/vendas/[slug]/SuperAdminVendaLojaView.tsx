"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { AdminLogoutButton } from "@/components/ui/AdminLogoutButton";
import { NomeCanal } from "@/components/admin/teifood/origem-badge";
import { EmptyState, Indicadores, KpiCard, Panel, PanelHeader, Segmented } from "@/components/admin/teifood/shared";
import { nomeOrigem } from "@/lib/integracoes/origens";
import { formatMoney, plural } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { DetalheLoja } from "@/lib/data/super-admin-vendas";
import type { Loja } from "@/lib/types";
import { SuperAdminShell } from "../../SuperAdminShell";

const PERIODOS = ["7 dias", "30 dias", "90 dias"] as const;
const DIAS_DO_PERIODO: Record<(typeof PERIODOS)[number], number> = { "7 dias": 7, "30 dias": 30, "90 dias": 90 };

const ROTULO_METODO: Record<string, string> = { pix: "Pix", debito: "Débito", credito: "Crédito", dinheiro: "Dinheiro", fiado: "Fiado", misto: "Dividido" };

function rotuloDia(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

export function SuperAdminVendaLojaView({ loja, detalheInicial, diasInicial }: { loja: Loja; detalheInicial: DetalheLoja; diasInicial: number }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const periodoInicial = (Object.entries(DIAS_DO_PERIODO).find(([, d]) => d === diasInicial)?.[0] as (typeof PERIODOS)[number]) ?? "30 dias";
  const [periodo, setPeriodo] = useState<(typeof PERIODOS)[number]>(periodoInicial);
  const [estado, setEstado] = useState<{ dias: number; detalhe: DetalheLoja }>({ dias: diasInicial, detalhe: detalheInicial });
  const diasDesejados = DIAS_DO_PERIODO[periodo];
  const carregando = diasDesejados !== estado.dias;

  function trocarPeriodo(novo: (typeof PERIODOS)[number]) {
    setPeriodo(novo);
    const params = new URLSearchParams(searchParams.toString());
    params.set("dias", String(DIAS_DO_PERIODO[novo]));
    router.replace(`/super-admin/vendas/${loja.slug}?${params.toString()}`, { scroll: false });
  }

  useEffect(() => {
    if (!carregando) return;
    let vivo = true;
    fetch(`/api/super-admin/detalhe-loja?lojaId=${loja.id}&dias=${diasDesejados}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => vivo && setEstado({ dias: diasDesejados, detalhe: d }))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [carregando, diasDesejados, loja.id]);

  const detalhe = estado.detalhe;
  const ticketMedio = detalhe.pedidos > 0 ? detalhe.faturamento / detalhe.pedidos : 0;
  const maiorQtdProduto = Math.max(1, ...detalhe.produtos.map((p) => p.quantidade));
  const maiorFaturamentoDia = Math.max(1, ...detalhe.porDia.map((d) => d.faturamento));

  return (
    <SuperAdminShell ativa="vendas" acao={<AdminLogoutButton />}>
      <div>
        <Link href="/super-admin/vendas" className="inline-flex items-center gap-1 text-sm font-bold text-admin-muted-foreground no-underline hover:text-admin-foreground">
          <ChevronLeft className="size-4" /> Vendas por loja
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-extrabold">{loja.nome}</h1>
          {!loja.ativa && <span className="rounded-md bg-admin-muted px-1.5 py-0.5 text-xs font-bold text-admin-muted-foreground">Desativada</span>}
        </div>
        <p className="text-sm text-admin-muted-foreground">/l/{loja.slug}</p>
      </div>

      <Indicadores
        itens={[
          { rotulo: "Faturamento no mês", valor: formatMoney(detalhe.mesAtual.faturamento) },
          { rotulo: "Pedidos no mês", valor: detalhe.mesAtual.pedidos },
          { rotulo: `Ticket médio (${periodo})`, valor: formatMoney(ticketMedio) },
        ]}
      />

      <Panel className={cn(carregando && "opacity-60")}>
        <PanelHeader title="Vendas por dia" eyebrow={periodo} action={<Segmented items={[...PERIODOS]} value={periodo} onChange={(v) => trocarPeriodo(v as (typeof PERIODOS)[number])} />} />
        {detalhe.porDia.every((d) => d.pedidos === 0) ? (
          <EmptyState illustration="chart" title="Sem venda nesse período." />
        ) : (
          <ul aria-label="Faturamento por dia" className="flex h-52 items-stretch gap-1 overflow-x-auto px-4 pb-3 pt-4 sm:gap-1.5">
            {detalhe.porDia.map((d) => (
              <li key={d.dia} title={`${rotuloDia(d.dia)}: ${formatMoney(d.faturamento)} · ${plural(d.pedidos, "pedido", "pedidos")}`} className="flex min-w-[10px] flex-1 flex-col items-center gap-1">
                <div aria-hidden className="flex w-full flex-1 flex-col items-center justify-end border-b border-admin-border">
                  <div className="w-full" style={{ height: `${(d.faturamento / maiorFaturamentoDia) * 85}%` }}>
                    <div className={cn("h-full min-h-0.5 w-full rounded-t-[4px]", d.pedidos > 0 ? "bg-mostarda" : "bg-admin-muted")} />
                  </div>
                </div>
                <span aria-hidden className="h-4 whitespace-nowrap text-[11px] text-admin-muted-foreground">
                  {detalhe.porDia.length <= 31 ? rotuloDia(d.dia) : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Panel>
          <PanelHeader title="Mais vendidos" eyebrow={periodo} />
          {detalhe.produtos.length === 0 ? (
            <EmptyState illustration="menu" title="Nenhum produto vendido nesse período." />
          ) : (
            <ul className="space-y-2.5 px-4 pb-4 sm:px-5">
              {detalhe.produtos.map((p) => (
                <li key={p.nome} className="text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate font-semibold">{p.nome}</span>
                    <span className="shrink-0 tabular-nums text-admin-muted-foreground">
                      {plural(p.quantidade, "un.", "un.")} · {formatMoney(p.receita)}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-admin-muted">
                    <div className="h-full rounded-full bg-mostarda" style={{ width: `${(p.quantidade / maiorQtdProduto) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <div className="space-y-4">
          <KpiCard label="Pedidos" value={String(detalhe.pedidos)} caption={periodo} />
          <KpiCard label="Faturamento" value={formatMoney(detalhe.faturamento)} caption={periodo} />

          <Panel>
            <PanelHeader title="Canal" />
            <ul className="space-y-1.5 px-4 pb-4 sm:px-5">
              {detalhe.porOrigem.map((o) => (
                <li key={o.origem} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate font-semibold"><NomeCanal texto={nomeOrigem(o.origem)} /></span>
                  <span className="shrink-0 tabular-nums text-admin-muted-foreground">
                    {plural(o.pedidos, "pedido", "pedidos")} · {formatMoney(o.receita)}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel>
            <PanelHeader title="Pagamento" />
            <ul className="space-y-1.5 px-4 pb-4 sm:px-5">
              {detalhe.porMetodo.map((m) => (
                <li key={m.metodo} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate font-semibold">{ROTULO_METODO[m.metodo] ?? m.metodo}</span>
                  <span className="shrink-0 tabular-nums text-admin-muted-foreground">
                    {plural(m.pedidos, "pedido", "pedidos")} · {formatMoney(m.receita)}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </SuperAdminShell>
  );
}
