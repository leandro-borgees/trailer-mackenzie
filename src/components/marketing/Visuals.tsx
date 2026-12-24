"use client";

import { MarcaIfood } from "./MarcaIfood";
import { useEffect, useState } from "react";
import { Bell, Bike, ClipboardList, Link2, Printer, QrCode, Store, Timer } from "lucide-react";
import { cn } from "@/lib/cn";

/* ---------- Pedidos de exemplo (nada aqui vem do banco) ---------- */
type Origin = "site" | "ifood" | "balcao";
const originMeta: Record<Origin, { label: string; className: string }> = {
  site: { label: "Cardápio próprio", className: "" },
  ifood: { label: "iFood", className: "" },
  balcao: { label: "Balcão", className: "" },
};
const sampleOrders: { n: number; name: string; items: string; origin: Origin; secs: number; total: string }[] = [
  { n: 1042, name: "Juliana", items: "2× Smash duplo · Fritas", origin: "site", secs: 95, total: "R$ 68,70" },
  { n: 1041, name: "Marcos", items: "X-Bacon · Coca 350 ml", origin: "ifood", secs: 412, total: "R$ 41,90" },
  { n: 1040, name: "Rafael", items: "Combo da casa", origin: "balcao", secs: 640, total: "R$ 54,00" },
  { n: 1039, name: "Patrícia", items: "Chicken crispy · Limonada", origin: "site", secs: 905, total: "R$ 46,80" },
];

/** Relógio das demonstrações: só anda (ele e as animações CSS) com o bloco na tela e a aba visível. */
function useTick() {
  const [t, setT] = useState(0);
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let naTela = false;
    let id: ReturnType<typeof setInterval> | undefined;
    const ajustar = () => {
      const roda = naTela && !document.hidden;
      el.toggleAttribute("data-parado", !roda);
      clearInterval(id);
      if (roda) id = setInterval(() => setT((v) => v + 1), 1000);
    };
    const observador = new IntersectionObserver(([entrada]) => {
      naTela = entrada.isIntersecting;
      ajustar();
    });
    observador.observe(el);
    document.addEventListener("visibilitychange", ajustar);
    return () => {
      clearInterval(id);
      observador.disconnect();
      document.removeEventListener("visibilitychange", ajustar);
    };
  }, [el]);
  return [t, setEl] as const;
}
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

export function OriginTag({ origin }: { origin: Origin }) {
  const m = originMeta[origin];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md border border-admin-border px-2 py-0.5 text-[11px] font-bold text-admin-muted-foreground", m.className)}>
      {origin === "ifood" && <MarcaIfood />}
      {m.label}
    </span>
  );
}

function OrderCard({ o, tick, fresh }: { o: (typeof sampleOrders)[number]; tick: number; fresh?: boolean }) {
  const s = o.secs + tick;
  const late = s > 900;
  return (
    <div className={cn("rounded-xl border bg-admin-card p-3 shadow-site", fresh ? "site-arrive border-acao" : "border-admin-border", late && "border-admin-warning")}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-extrabold">
          #{o.n} · {o.name}
        </span>
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums",
            late ? "bg-admin-warning-soft text-admin-warning-foreground" : "bg-admin-muted text-admin-muted-foreground",
          )}
        >
          <Timer className="size-3" />
          {mmss(s)}
        </span>
      </div>
      <p className="mt-1 truncate text-xs text-admin-muted-foreground">{o.items}</p>
      <div className="mt-2 flex items-center justify-between gap-2">
        <OriginTag origin={o.origin} />
        <span className="text-xs font-extrabold">{o.total}</span>
      </div>
    </div>
  );
}

/* ---------- Convergência de canais (hero e seção) ---------- */
const channels = [
  { id: "site" as const, icon: Link2, label: "Cardápio próprio", sub: "Link e QR" },
  { id: "ifood" as const, icon: MarcaIfood, label: "iFood", sub: "Entra sozinho" },
  { id: "balcao" as const, icon: Store, label: "Balcão", sub: "Lançado na hora" },
];

/** `escuro`: as linhas e o selo ficam claros, para o bloco navy do topo. */
export function ChannelConvergence({ className, escuro = false }: { className?: string; escuro?: boolean }) {
  const [tick, ref] = useTick();
  return (
    <div ref={ref} className={cn("relative mx-auto w-full max-w-[560px] text-admin-foreground", className)} aria-label="Pedidos do cardápio próprio, iFood e balcão chegando numa fila única" role="img">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {channels.map((c) => (
          <div key={c.id} className="rounded-xl border border-admin-border bg-admin-card p-2.5 text-center shadow-site sm:p-3">
            <span className="mx-auto grid size-9 place-items-center rounded-lg bg-admin-muted text-admin-foreground">
              <c.icon className="size-4" />
            </span>
            <p className="mt-2 text-[12px] leading-tight font-extrabold sm:text-sm">{c.label}</p>
            <p className="text-[11px] text-admin-muted-foreground">{c.sub}</p>
          </div>
        ))}
      </div>
      <svg viewBox="0 0 300 70" className="block h-14 w-full sm:h-20" preserveAspectRatio="none" aria-hidden>
        {[50, 150, 250].map((x, i) => (
          <g key={x}>
            <path d={`M${x} 0 C ${x} 35, 150 35, 150 70`} fill="none" stroke={escuro ? "rgb(255 255 255 / 22%)" : "var(--admin-border)"} strokeWidth="2" vectorEffect="non-scaling-stroke" />
            <path
              d={`M${x} 0 C ${x} 35, 150 35, 150 70`}
              fill="none"
              stroke={escuro ? "#fff" : "var(--admin-primary)"}
              strokeWidth="2.5"
              vectorEffect="non-scaling-stroke"
              className="site-flow"
              style={{ animationDelay: `${i * 0.6}s` }}
            />
          </g>
        ))}
      </svg>
      <div className="rounded-2xl border border-admin-border bg-admin-card p-3 shadow-[0_24px_60px_-28px_color-mix(in_oklab,var(--admin-foreground)_35%,transparent)] sm:p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-extrabold">
            <ClipboardList className="size-4" />
            Fila única
          </p>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-admin-success-soft px-2.5 py-1 text-[11px] font-bold text-admin-success">
            <span className="site-pulse size-1.5 rounded-full bg-admin-success" />
            Ao vivo
          </span>
        </div>
        <div className="grid gap-2">
          {sampleOrders.slice(0, 3).map((o, i) => (
            <OrderCard key={o.n} o={o} tick={tick} fresh={i === 0} />
          ))}
        </div>
      </div>
      <div className="mt-3 flex justify-center">
        <span className={cn("rounded-full border border-dashed px-3 py-1.5 text-xs font-semibold", escuro ? "border-white/40 text-white/80" : "border-admin-muted-foreground/40 text-admin-muted-foreground")}>
          + Mais plataformas em breve
        </span>
      </div>
    </div>
  );
}

/* ---------- Painel ao vivo ---------- */
export function LivePanelMockup() {
  const [tick, ref] = useTick();
  return (
    <div ref={ref}
      className="overflow-hidden rounded-2xl border border-admin-border bg-admin-card shadow-[0_30px_80px_-30px_color-mix(in_oklab,var(--admin-foreground)_35%,transparent)]"
      role="img"
      aria-label="Painel MesaViva com pedidos em preparo e prontos"
    >
      <div className="flex h-10 items-center gap-2 border-b border-admin-border bg-admin-muted/60 px-4">
        <span className="size-2.5 rounded-full bg-admin-destructive/70" />
        <span className="size-2.5 rounded-full bg-admin-warning/70" />
        <span className="size-2.5 rounded-full bg-admin-success/70" />
        <span className="ml-3 hidden truncate rounded-md bg-admin-background px-3 py-1 text-[11px] text-admin-muted-foreground sm:block">
          mesaviva.com.br/l/sua-loja/gestao/pedidos
        </span>
      </div>
      <div className="p-3 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs text-admin-muted-foreground">Lanchonete da Praça · Aberta</p>
            <p className="text-lg font-extrabold">Pedidos</p>
          </div>
          <span className="site-ring inline-flex items-center gap-2 rounded-lg bg-acao-suave px-3 py-2 text-xs font-bold text-acao">
            <Bell className="size-3.5" />1 pedido novo
          </span>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-coluna p-2.5">
            <p className="mb-2 px-1 text-xs font-extrabold text-sit-preparo">Em preparo · 3</p>
            <div className="grid gap-2">
              {sampleOrders.slice(0, 3).map((o, i) => (
                <OrderCard key={o.n} o={o} tick={tick} fresh={i === 0} />
              ))}
            </div>
          </div>
          <div className="hidden rounded-xl bg-coluna p-2.5 sm:block">
            <p className="mb-2 px-1 text-xs font-extrabold text-sit-pronto">Prontos · 1</p>
            <OrderCard o={sampleOrders[3]} tick={tick} />
            <div className="mt-2 grid place-items-center rounded-xl border border-dashed border-admin-border p-5 text-center text-xs text-admin-muted-foreground">
              <Printer className="mb-1 size-4" />
              Comanda impressa
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- Tela de celular (sem moldura de aparelho) ---------- */
export function PhoneScreen() {
  const [tick, ref] = useTick();
  const abas: [typeof Store, string, boolean?][] = [
    [ClipboardList, "Pedidos", true],
    [QrCode, "Cardápio"],
    [Bike, "Entregas"],
    [Store, "Loja"],
  ];
  return (
    <div ref={ref}
      className="mx-auto w-full max-w-[300px] overflow-hidden rounded-[28px] border border-admin-border bg-admin-background shadow-[0_30px_70px_-30px_color-mix(in_oklab,var(--admin-foreground)_40%,transparent)]"
      role="img"
      aria-label="Fila de pedidos no celular"
    >
      <div className="bg-admin-card px-4 pt-5 pb-3">
        <p className="text-[11px] text-admin-muted-foreground">Hoje · 32 pedidos · R$ 1.486</p>
        <p className="text-lg font-extrabold">Fila de pedidos</p>
      </div>
      <div className="grid gap-2 p-3">
        {sampleOrders.slice(0, 3).map((o, i) => (
          <OrderCard key={o.n} o={o} tick={tick} fresh={i === 0} />
        ))}
      </div>
      <div className="grid grid-cols-4 border-t border-admin-border bg-admin-card py-2 text-center text-[10px] font-bold text-admin-muted-foreground">
        {abas.map(([Icon, l, ativa]) => (
          <span key={l} className={cn("grid justify-items-center gap-1", ativa && "text-acao")}>
            <Icon className="size-4" />
            {l}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ---------- Antes x Depois ---------- */
export function BeforeScene() {
  const cartoes: [string, string, string][] = [
    ["iFood", "3 novos", "-rotate-2"],
    ["Cardápio", "Loja fechada?", "rotate-1"],
    ["Anotações", "Sem cebola, de quem?", "-rotate-1"],
  ];
  return (
    <div className="relative grid min-h-[300px] gap-3 rounded-2xl border border-admin-border bg-admin-muted/60 p-4 sm:grid-cols-3" role="img" aria-label="Antes: um aparelho para cada app, anotações e pedidos perdidos">
      {cartoes.map(([t, s, r], i) => (
        <div key={t} className={cn("rounded-xl border border-admin-border bg-admin-card p-3 shadow-site", r)}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold">{t}</span>
            <span className={cn("site-pulse size-2 rounded-full", i === 1 ? "bg-admin-warning" : "bg-admin-destructive")} />
          </div>
          <div className="mt-3 space-y-1.5">
            <span className="block h-2 w-4/5 rounded bg-admin-muted" />
            <span className="block h-2 w-3/5 rounded bg-admin-muted" />
            <span className="block h-2 w-2/3 rounded bg-admin-muted" />
          </div>
          <p className="mt-3 text-xs font-bold text-admin-destructive">{s}</p>
        </div>
      ))}
      <p className="self-end text-sm font-bold text-admin-muted-foreground sm:col-span-3">3 telas, 2 cardápios, 1 pedido esquecido.</p>
    </div>
  );
}

export function AfterScene() {
  const [tick, ref] = useTick();
  return (
    <div ref={ref} className="grid min-h-[300px] content-start gap-2 rounded-2xl border-2 border-acao bg-admin-card p-4" role="img" aria-label="Depois: todos os pedidos numa fila só, com tempo de preparo">
      {sampleOrders.slice(0, 3).map((o) => (
        <OrderCard key={o.n} o={o} tick={tick} />
      ))}
      <p className="mt-1 text-sm font-bold">Uma tela. Um cardápio. Nada esquecido.</p>
    </div>
  );
}
