"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, ChevronUp } from "lucide-react";
import { AdminLogoutButton } from "@/components/ui/AdminLogoutButton";
import { NomeCanal } from "@/components/admin/teifood/origem-badge";
import { EmptyState, Indicadores, PageHeader, Panel, SearchBox, Segmented } from "@/components/admin/teifood/shared";
import { nomeOrigem } from "@/lib/integracoes/origens";
import { formatMoney, plural } from "@/lib/format";
import type { DetalheLoja, ResumoLoja } from "@/lib/data/super-admin-vendas";
import { SuperAdminShell } from "../SuperAdminShell";

const PERIODOS = ["7 dias", "30 dias", "90 dias"] as const;
const DIAS_DO_PERIODO: Record<(typeof PERIODOS)[number], number> = { "7 dias": 7, "30 dias": 30, "90 dias": 90 };

const ROTULO_METODO: Record<string, string> = { pix: "Pix", debito: "Débito", credito: "Crédito", dinheiro: "Dinheiro", fiado: "Fiado", misto: "Dividido" };

export function SuperAdminVendasView({ resumoInicial, diasInicial }: { resumoInicial: ResumoLoja[]; diasInicial: number }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const periodoInicial = (Object.entries(DIAS_DO_PERIODO).find(([, d]) => d === diasInicial)?.[0] as (typeof PERIODOS)[number]) ?? "30 dias";
  const [periodo, setPeriodo] = useState<(typeof PERIODOS)[number]>(periodoInicial);
  const [busca, setBusca] = useState("");
  const [expandida, setExpandida] = useState<string | null>(null);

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
      <PageHeader title="Vendas por loja" />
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
      {visiveis.length === 0 ? (
        <Panel>
          <EmptyState
            illustration="chart"
            title={lojas.length === 0 ? "Nenhuma loja cadastrada ainda." : "Nenhuma loja encontrada com essa busca."}
          />
        </Panel>
      ) : (
        <div className="space-y-2.5">
          {visiveis.map((loja) => (
            <LinhaLoja
              key={loja.lojaId}
              loja={loja}
              dias={DIAS_DO_PERIODO[periodo]}
              aberta={expandida === loja.lojaId}
              onToggle={() => setExpandida((atual) => (atual === loja.lojaId ? null : loja.lojaId))}
            />
          ))}
        </div>
      )}
    </SuperAdminShell>
  );
}

function LinhaLoja({ loja, dias, aberta, onToggle }: { loja: ResumoLoja; dias: number; aberta: boolean; onToggle: () => void }) {
  return (
    <Panel className="overflow-hidden">
      <button
        onClick={onToggle}
        className="flex w-full flex-wrap items-center gap-3 px-4 py-3.5 text-left sm:px-5"
        aria-expanded={aberta}
      >
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 truncate font-extrabold">
            {loja.nome}
            {!loja.ativa && <span className="shrink-0 rounded-md bg-admin-muted px-1.5 py-0.5 text-xs font-bold text-admin-muted-foreground">Desativada</span>}
          </p>
          <p className="truncate text-xs text-admin-muted-foreground">/l/{loja.slug}</p>
        </div>
        <div className="flex shrink-0 items-center gap-5 text-right">
          <div>
            <p className="text-xs font-semibold text-admin-muted-foreground">Pedidos</p>
            <p className="font-extrabold tabular-nums">{loja.pedidos}</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-admin-muted-foreground">Faturamento</p>
            <p className="font-extrabold tabular-nums">{formatMoney(loja.faturamento)}</p>
          </div>
          <div className="hidden sm:block">
            <p className="text-xs font-semibold text-admin-muted-foreground">Ticket médio</p>
            <p className="font-extrabold tabular-nums">{formatMoney(loja.ticketMedio)}</p>
          </div>
          {aberta ? <ChevronUp className="size-5 text-admin-muted-foreground" /> : <ChevronDown className="size-5 text-admin-muted-foreground" />}
        </div>
      </button>
      {aberta && <DetalheLojaPainel lojaId={loja.lojaId} dias={dias} />}
    </Panel>
  );
}

function DetalheLojaPainel({ lojaId, dias }: { lojaId: string; dias: number }) {
  const [resultado, setResultado] = useState<{ chave: string; detalhe: DetalheLoja | null; erro: boolean }>({ chave: "", detalhe: null, erro: false });
  const chave = `${lojaId}:${dias}`;

  useEffect(() => {
    let vivo = true;
    fetch(`/api/super-admin/detalhe-loja?lojaId=${lojaId}&dias=${dias}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => vivo && setResultado({ chave, detalhe: d, erro: false }))
      .catch(() => vivo && setResultado({ chave, detalhe: null, erro: true }));
    return () => {
      vivo = false;
    };
  }, [lojaId, dias, chave]);

  const detalhe = resultado.chave === chave ? resultado.detalhe : null;
  const erro = resultado.chave === chave && resultado.erro;

  const maiorQtd = useMemo(() => Math.max(1, ...(detalhe?.produtos.map((p) => p.quantidade) ?? [1])), [detalhe]);

  if (erro) return <p className="border-t border-admin-border px-4 py-5 text-sm text-admin-muted-foreground sm:px-5">Não deu pra carregar o detalhe dessa loja.</p>;
  if (!detalhe) return <p className="border-t border-admin-border px-4 py-5 text-sm text-admin-muted-foreground sm:px-5">Carregando…</p>;
  if (detalhe.pedidos === 0) return <p className="border-t border-admin-border px-4 py-5 text-sm text-admin-muted-foreground sm:px-5">Sem venda nesse período.</p>;

  return (
    <div className="grid gap-4 border-t border-admin-border p-4 sm:grid-cols-2 sm:p-5">
      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-admin-muted-foreground">Mais vendidos</p>
        <ul className="space-y-1.5">
          {detalhe.produtos.map((p) => (
            <li key={p.nome} className="text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate font-semibold">{p.nome}</span>
                <span className="shrink-0 tabular-nums text-admin-muted-foreground">
                  {plural(p.quantidade, "un.", "un.")} · {formatMoney(p.receita)}
                </span>
              </div>
              <div className="mt-0.5 h-1.5 rounded-full bg-admin-muted">
                <div className="h-full rounded-full bg-admin-primary" style={{ width: `${(p.quantidade / maiorQtd) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-admin-muted-foreground">Canal</p>
          <ul className="space-y-1.5">
            {detalhe.porOrigem.map((o) => (
              <li key={o.origem} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate font-semibold"><NomeCanal texto={nomeOrigem(o.origem)} /></span>
                <span className="shrink-0 tabular-nums text-admin-muted-foreground">
                  {plural(o.pedidos, "pedido", "pedidos")} · {formatMoney(o.receita)}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-admin-muted-foreground">Pagamento</p>
          <ul className="space-y-1.5">
            {detalhe.porMetodo.map((m) => (
              <li key={m.metodo} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate font-semibold">{ROTULO_METODO[m.metodo] ?? m.metodo}</span>
                <span className="shrink-0 tabular-nums text-admin-muted-foreground">
                  {plural(m.pedidos, "pedido", "pedidos")} · {formatMoney(m.receita)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
