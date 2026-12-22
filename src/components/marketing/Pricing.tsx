"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { cn } from "@/lib/cn";
import { brl, comparacao, faq, periodos, planos, precoDoPlano, queryEscolha, type PeriodId, type PlanId, type Plano } from "@/lib/marketing/planos";

export function BillingToggle({ value, onChange }: { value: PeriodId; onChange: (v: PeriodId) => void }) {
  return (
    <div role="radiogroup" aria-label="Período de cobrança" className="inline-flex max-w-full rounded-xl border border-admin-border bg-admin-card p-1 shadow-site">
      {periodos.map((p) => (
        <button
          key={p.id}
          type="button"
          role="radio"
          aria-checked={value === p.id}
          onClick={() => onChange(p.id)}
          className={cn(
            "flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-bold transition-colors sm:px-4",
            value === p.id ? "bg-admin-foreground text-admin-card" : "text-admin-muted-foreground hover:text-admin-foreground",
          )}
        >
          {p.label}
          {p.badge && (
            <span className={cn("rounded px-1 text-[11px]", value === p.id ? "bg-white/20" : "bg-admin-success-soft text-admin-success")}>{p.badge}</span>
          )}
        </button>
      ))}
    </div>
  );
}

export function PriceLine({ plano, periodo, size = "lg" }: { plano: Plano; periodo: PeriodId; size?: "lg" | "sm" }) {
  const p = precoDoPlano(plano, periodo);
  return (
    <div>
      <p className="flex items-baseline gap-1">
        <span className={cn("font-extrabold tracking-tight tabular-nums", size === "lg" ? "text-4xl" : "text-2xl")}>{brl(p.perMonth)}</span>
        <span className="text-sm text-admin-muted-foreground">/mês</span>
      </p>
      <p className="mt-1 min-h-5 text-xs text-admin-muted-foreground">
        {p.months > 1 ? (
          <>
            {brl(p.total)} a cada {p.months} meses
            {p.discount ? (
              <>
                {" "}
                · <s>{brl(plano.monthly)}</s>
              </>
            ) : null}
          </>
        ) : (
          "Cobrado todo mês"
        )}
      </p>
    </div>
  );
}

export function PlanCard({
  plano,
  periodo,
  selected,
  onSelect,
  cta,
}: {
  plano: Plano;
  periodo: PeriodId;
  selected?: boolean;
  onSelect?: () => void;
  cta?: "link" | "select";
}) {
  const body = (
    <>
      {plano.featured && (
        <span className="absolute -top-3 left-5 rounded-full bg-lilas px-3 py-1 text-[11px] font-extrabold text-lilas-texto">
          Mais escolhido
        </span>
      )}
      <p className="text-lg font-extrabold">{plano.name}</p>
      <p className="mt-1 min-h-10 text-sm leading-5 text-admin-muted-foreground">{plano.tagline}</p>
      <div className="mt-5">
        <PriceLine plano={plano} periodo={periodo} />
      </div>
      <p className="mt-4 rounded-lg bg-admin-muted px-3 py-2 text-xs font-bold">{plano.ordersLabel}</p>
      {/* no celular, a escolha do plano é uma lista curta: os itens abrem no plano selecionado */}
      <ul className={cn("mt-5 space-y-2.5", cta === "select" && !selected && "hidden sm:block")}>
        {plano.highlights.map((h) => (
          <li key={h} className="flex gap-2 text-sm">
            <Check className="mt-0.5 size-4 shrink-0 text-admin-success" />
            {h}
          </li>
        ))}
      </ul>
    </>
  );
  const cls = cn(
    "relative flex h-full flex-col rounded-2xl border bg-admin-card p-5 text-left shadow-site transition-all sm:p-6",
    plano.featured ? "border-admin-foreground" : "border-admin-border",
    selected && "ring-2 ring-admin-foreground",
  );
  if (cta === "select")
    return (
      <button type="button" role="radio" aria-checked={selected} onClick={onSelect} className={cn(cls, "hover:border-admin-foreground focus-visible:ring-2 focus-visible:ring-admin-ring focus-visible:outline-none")}>
        {body}
        <span className={cn("mt-6 flex h-11 items-center justify-center rounded-lg text-sm font-bold", selected ? "bg-admin-foreground text-admin-card" : "border border-admin-border")}>
          {selected ? "Selecionado" : "Escolher"}
        </span>
      </button>
    );
  return (
    <article className={cls}>
      {body}
      <div className="mt-auto pt-6">
        <Button asChild variant={plano.featured ? "default" : "outline"} className="h-12 w-full rounded-lg font-bold">
          <Link href={`/mesaviva/assinar?${queryEscolha({ plano: plano.id, periodo })}`} className="no-underline">
            Assinar {plano.name}
          </Link>
        </Button>
      </div>
    </article>
  );
}

function Cell({ v }: { v: boolean | string }) {
  if (v === true) return <Check className="mx-auto size-5 text-admin-success" aria-label="Incluso" />;
  if (v === false) return <Minus className="mx-auto size-4 text-admin-muted-foreground/50" aria-label="Não incluso" />;
  return <span className="text-sm font-bold">{v}</span>;
}

export function PlanComparison() {
  const [mobilePlan, setMobilePlan] = useState<PlanId>("completo");
  return (
    <div>
      {/* Computador: tabela */}
      <div className="hidden overflow-hidden rounded-2xl border border-admin-border bg-admin-card shadow-site md:block">
        <table className="w-full text-left">
          <caption className="sr-only">Comparação de recursos por plano</caption>
          <thead className="bg-admin-muted/60">
            <tr>
              <th scope="col" className="p-4 text-sm font-extrabold">Recurso</th>
              {planos.map((p) => (
                <th key={p.id} scope="col" className={cn("p-4 text-center text-sm font-extrabold", p.featured && "underline decoration-lilas decoration-4 underline-offset-8")}>
                  {p.name}
                </th>
              ))}
            </tr>
          </thead>
          {comparacao.map((g) => (
            <tbody key={g.group}>
              <tr>
                <th colSpan={5} scope="colgroup" className="border-t border-admin-border bg-admin-background px-4 pt-5 pb-2 text-sm font-extrabold text-admin-muted-foreground">
                  {g.group}
                </th>
              </tr>
              {g.rows.map((r) => (
                <tr key={r.label} className="border-t border-admin-border">
                  <th scope="row" className="p-4 text-sm font-semibold">{r.label}</th>
                  {planos.map((p) => (
                    <td key={p.id} className={cn("p-4 text-center", p.featured && "bg-admin-muted/50")}>
                      <Cell v={r.values[p.id]} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      {/* Celular: seletor de plano + lista (sem rolagem lateral) */}
      <div className="md:hidden">
        <div role="tablist" aria-label="Escolha um plano para ver os recursos" className="grid grid-cols-4 gap-1 rounded-xl border border-admin-border bg-admin-card p-1">
          {planos.map((p) => (
            <button
              key={p.id}
              role="tab"
              aria-selected={mobilePlan === p.id}
              onClick={() => setMobilePlan(p.id)}
              className={cn("min-h-11 rounded-lg text-xs font-bold", mobilePlan === p.id ? "bg-admin-foreground text-admin-card" : "text-admin-muted-foreground")}
            >
              {p.name}
            </button>
          ))}
        </div>
        <div className="mt-3 rounded-2xl border border-admin-border bg-admin-card shadow-site">
          {comparacao.map((g) => (
            <div key={g.group}>
              <p className="border-b border-admin-border px-4 pt-4 pb-2 text-sm font-extrabold text-admin-muted-foreground">{g.group}</p>
              {g.rows.map((r) => (
                <div key={r.label} className="flex min-h-12 items-center justify-between gap-3 border-b border-admin-border px-4 py-2 last:border-0">
                  <span className="text-sm">{r.label}</span>
                  <span className="shrink-0 text-right">
                    <Cell v={r.values[mobilePlan]} />
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function FaqAccordion({ perguntas = faq }: { perguntas?: [string, string][] }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="divide-y divide-admin-border rounded-2xl border border-admin-border bg-admin-card shadow-site">
      {perguntas.map(([q, a], i) => {
        const isOpen = open === i;
        return (
          <div key={q}>
            <h3>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`faq-${i}`}
                onClick={() => setOpen(isOpen ? null : i)}
                className="flex min-h-16 w-full items-center justify-between gap-4 px-5 py-4 text-left font-extrabold focus-visible:ring-2 focus-visible:ring-admin-ring focus-visible:outline-none focus-visible:ring-inset"
              >
                {q}
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-admin-muted">
                  <Plus className={cn("size-4 transition-transform", isOpen && "rotate-45")} />
                </span>
              </button>
            </h3>
            <div id={`faq-${i}`} hidden={!isOpen} className="px-5 pr-14 pb-5 leading-7 text-admin-muted-foreground">
              {a}
            </div>
          </div>
        );
      })}
    </div>
  );
}
