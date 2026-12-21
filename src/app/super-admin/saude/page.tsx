import Link from "next/link";
import { getSaude } from "@/lib/data/saude-admin";

export const dynamic = "force-dynamic";

const ROTULOS = {
  cobranca: "Cobrança",
  webhook_pagamento: "Webhook de pagamento",
  ifood_polling: "Polling do iFood",
  ifood_shipping: "Entrega do iFood (Shipping)",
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
  const { eventos, polling } = await getSaude();

  return (
    <div className="min-h-dvh bg-bg pb-10">
      <div className="mx-auto max-w-4xl px-5 sm:px-8">
        <div className="pt-5.5 pb-1.5">
          <Link href="/super-admin" className="text-sm text-ink-soft">← Super admin</Link>
          <h1 className="mt-2 font-display text-2xl font-bold">Saúde do sistema</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Falhas de cobrança, webhooks de pagamento e polling do iFood</p>
        </div>

        <h2 className="mt-6 mb-2 text-sm font-extrabold">Polling do iFood (deveria rodar a cada 30 s)</h2>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {polling.length === 0 && <p className="text-sm text-ink-soft">Nenhuma loja com iFood conectado.</p>}
          {polling.map((p) => {
            const parado = p.parado;
            return (
              <div key={p.conta_id} className="cartao-suave rounded-2xl px-4 py-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[0.95rem] font-extrabold">{p.loja_nome}{p.conta_nome ? ` · ${p.conta_nome}` : ""}</span>
                  <span className={`text-xs font-extrabold ${parado ? "text-red-600" : "text-green-700"}`}>{parado ? "PARADO" : "OK"}</span>
                </div>
                <p className="mt-0.5 text-[0.78rem] text-ink-soft">Último polling: {haQuanto(p.ultimo_polling_em)}</p>
                {p.ultimo_erro && <p className="mt-1 text-[0.78rem] text-red-600">{p.ultimo_erro}</p>}
              </div>
            );
          })}
        </div>

        <h2 className="mt-8 mb-2 text-sm font-extrabold">Últimas falhas</h2>
        <div className="grid gap-2.5">
          {eventos.length === 0 && <p className="text-sm text-ink-soft">Nenhuma falha registrada. 🎉</p>}
          {eventos.map((e) => (
            <div key={e.id} className="cartao-suave rounded-2xl px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-x-3 text-[0.78rem] text-ink-soft">
                <span className="font-extrabold text-ink">{ROTULOS[e.tipo]}{e.loja_nome ? ` · ${e.loja_nome}` : ""}</span>
                <span>{fmt(e.criado_em)}</span>
              </div>
              <p className="mt-1 break-words text-[0.85rem]">{e.mensagem}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
