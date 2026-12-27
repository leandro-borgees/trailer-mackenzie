import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { Indicadores, PageHeader, Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { SuperAdminShell } from "../SuperAdminShell";
import { Atualizar } from "./Atualizar";
import { getMetricasShipping, getSaude } from "@/lib/data/saude-admin";

export const dynamic = "force-dynamic";

const ROTULOS = {
  cobranca: "Cobrança",
  webhook_pagamento: "Webhook de pagamento",
  ifood_polling: "Polling do iFood",
  ifood_shipping: "Entrega do iFood (Shipping)",
  push_pedido: "Falha no aviso de pedido novo",
  "99food_webhook": "Webhook da 99Food",
} as const;

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });

function haQuanto(iso: string | null): string {
  if (!iso) return "nunca";
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 90) return `há ${s} s`;
  if (s < 5400) return `há ${Math.round(s / 60)} min`;
  return `há ${Math.round(s / 3600)} h`;
}

export default async function Saude() {
  const [{ eventos, polling }, metricasShipping] = await Promise.all([getSaude(), getMetricasShipping()]);

  const parados = polling.filter((p) => p.parado).length;

  return (
    <SuperAdminShell ativa="saude">
      <Link href="/super-admin" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-admin-muted-foreground no-underline hover:text-admin-foreground">
        <ArrowLeft className="size-4" /> Lojas
      </Link>
      <PageHeader title="Saúde do sistema" description="Falhas de cobrança, webhooks de pagamento e polling do iFood" action={<Atualizar />} />
      <Indicadores
        itens={[
          { rotulo: "Polling parado", valor: parados, situacao: parados ? "erro" : "pronto" },
          { rotulo: "Polling em dia", valor: polling.length - parados },
          { rotulo: "Últimas falhas", valor: eventos.length, situacao: eventos.length ? "erro" : "pronto" },
        ]}
      />

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel className="lg:order-2">
          <PanelHeader icone={<ChannelLogo origem="ifood" />} title="Polling do iFood" description="Deveria rodar a cada 30 s" />
          {polling.length === 0 && <p className="px-4 py-4 text-sm text-admin-muted-foreground">Nenhuma loja com iFood conectado.</p>}
          <ul className="divide-y divide-admin-border">
            {polling.map((p) => (
              <li key={p.conta_id} className="px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate font-extrabold">{p.loja_nome}{p.conta_nome ? ` · ${p.conta_nome}` : ""}</span>
                  <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-extrabold ${p.parado ? "bg-sit-erro-suave text-sit-erro" : "bg-sit-pronto-suave text-sit-pronto"}`}>
                    {p.parado ? "PARADO" : "OK"}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-admin-muted-foreground">Último polling: {haQuanto(p.ultimo_polling_em)}</p>
                {p.ultimo_erro && <p className="mt-1 text-xs break-words text-sit-erro">{p.ultimo_erro}</p>}
              </li>
            ))}
          </ul>
        </Panel>

        <Panel className="lg:order-1">
          <PanelHeader title="Últimas falhas" />
          {eventos.length === 0 && <p className="px-4 py-4 text-sm text-admin-muted-foreground">Nenhuma falha registrada.</p>}
          <ul className="divide-y divide-admin-border">
            {eventos.map((e) => (
              <li key={e.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs text-admin-muted-foreground">
                  <span className="font-extrabold text-sit-erro">{ROTULOS[e.tipo]}{e.loja_nome ? ` · ${e.loja_nome}` : ""}</span>
                  <span className="tabular-nums">{fmt(e.criado_em)}</span>
                </div>
                <p className="mt-1 text-sm break-words">{e.mensagem}</p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel>
        <PanelHeader icone={<ChannelLogo origem="ifood" />} title="Entrega do iFood (Shipping), últimas 24 h" description="Vermelho: erro acima de 5% ou p95 acima de 30 s (limites do iFood)." />
        {metricasShipping === null ? (
          <p className="px-4 py-4 text-sm text-admin-muted-foreground">Métricas indisponíveis.</p>
        ) : metricasShipping.length === 0 ? (
          <p className="px-4 py-4 text-sm text-admin-muted-foreground">Nenhuma operação nas últimas 24 h.</p>
        ) : (
          <ul className="divide-y divide-admin-border">
            {metricasShipping.map((m) => (
              <li key={m.operacao} className="px-4 py-3 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,5fr)] md:items-center md:gap-4">
                <p className="font-extrabold break-words">{m.operacao}</p>
                <dl className="mt-2 grid grid-cols-3 gap-2 text-sm tabular-nums md:mt-0 md:grid-cols-5">
                  {[
                    { r: "Total", v: m.total },
                    { r: "Falhas", v: m.falhas },
                    { r: "Erro", v: `${(m.taxaErro * 100).toFixed(0)}%`, cor: m.taxaErro > 0.05 ? "text-sit-erro" : "text-sit-pronto" },
                    { r: "Mediana", v: `${m.medianaMs} ms` },
                    { r: "p95", v: `${m.p95Ms} ms`, cor: m.p95Ms > 30000 ? "text-sit-erro" : "" },
                  ].map((c) => (
                    <div key={c.r}>
                      <dt className="text-xs text-admin-muted-foreground">{c.r}</dt>
                      <dd className={`font-extrabold ${c.cor ?? ""}`}>{c.v}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </SuperAdminShell>
  );
}
