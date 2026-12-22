"use client";

// Home do site de vendas da MesaViva (/mesaviva): conceito "Todos os seus pedidos. Uma fila só."
// Desenhada no Lovable (projeto "Restaurant Hub") e portada em 2026-10-01. Só promete o que o
// sistema faz hoje: cardápio próprio com Pix/cartão, iFood, balcão, retirada e entrega própria.
import { useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight, BarChart3, Bell, Bike, Check, ClipboardList, Copy, CreditCard, Layers, Link2, MessageCircle, MonitorSmartphone,
  Percent, Printer, QrCode, SearchX, ShoppingBag, Smartphone, Store, Tablet, Tag, Timer, ToggleLeft, UserX, Users, Utensils,
} from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { cn } from "@/lib/cn";
import { planos, type PeriodId } from "@/lib/marketing/planos";
import { HREF_ASSINAR, SiteFooter, SiteHeader } from "./SiteHeader";
import { AfterScene, BeforeScene, ChannelConvergence, LivePanelMockup, PhoneScreen } from "./Visuals";
import { BillingToggle, FaqAccordion, PlanCard, PlanComparison } from "./Pricing";

function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("text-xs font-extrabold tracking-[0.14em] text-admin-primary uppercase", className)}>{children}</p>;
}

function SectionHeading({ eyebrow, title, text, center, dark }: { eyebrow: string; title: ReactNode; text?: string; center?: boolean; dark?: boolean }) {
  return (
    <div className={cn("max-w-2xl", center && "mx-auto text-center")}>
      <Eyebrow className={dark ? "text-[color-mix(in_oklab,var(--admin-primary)_40%,white)]" : undefined}>{eyebrow}</Eyebrow>
      <h2 className="site-h2 mt-3 font-extrabold tracking-tight">{title}</h2>
      {text && <p className={cn("mt-4 text-base leading-7 sm:text-lg", dark ? "text-admin-ink-muted" : "text-admin-muted-foreground")}>{text}</p>}
    </div>
  );
}

const wrap = "mx-auto max-w-7xl px-4 sm:px-8";

const proofs = [
  { icon: QrCode, text: "Pix e cartão direto na sua conta" },
  { icon: ShoppingBag, text: "iFood na mesma fila" },
  { icon: Link2, text: "Seu cardápio no seu link" },
  { icon: MonitorSmartphone, text: "Sem instalar nada" },
];
const pains = [
  { icon: Tablet, fix: "Uma tela só para todos os canais", title: "Em vez de um tablet para cada app" },
  { icon: SearchX, fix: "Alerta sonoro e cronômetro em cada pedido", title: "Em vez de pedido que se perde no caos" },
  { icon: ToggleLeft, fix: "Abriu aqui, abriu em todo lugar", title: "Em vez de aberta no iFood e fechada no site" },
  { icon: Copy, fix: "Cardápio do iFood importado em minutos", title: "Em vez de cadastrar o cardápio duas vezes" },
  { icon: UserX, fix: "Clientes do site e do iFood numa lista só", title: "Em vez de cliente que pede uma vez e some" },
  { icon: Percent, fix: "Seu cardápio próprio com Pix e cartão na sua conta", title: "Em vez de a comissão comer a sua margem" },
];
const channelDetails = {
  site: { icon: Link2, label: "Cardápio próprio", points: ["Link e QR com a cara da sua loja", "Pix e cartão caindo na sua conta", "Retirada no balcão ou entrega por km"] },
  ifood: { icon: ShoppingBag, label: "iFood", points: ["Pedidos entram sozinhos na fila", "Cardápio importado, sem redigitar", "Loja abre e fecha junto", "Chat com o cliente pelo painel"] },
  balcao: { icon: Store, label: "Balcão", points: ["Lance o pedido de quem chegou", "Mesma comanda, mesmo cronômetro", "Tudo conta nos seus relatórios"] },
};
const steps = [
  { icon: Smartphone, title: "O cliente pede", text: "Pelo seu link, pelo QR na mesa ou pelo iFood." },
  { icon: Bell, title: "Toca no seu painel", text: "Alerta sonoro, origem do pedido e itens claros." },
  { icon: Timer, title: "Você prepara", text: "Cronômetro de preparo e comanda de 80 mm impressa." },
  { icon: Bike, title: "Retira ou entrega", text: "No balcão ou com entrega própria por faixa de km." },
];
const features = [
  { icon: ClipboardList, title: "Fila em tempo real", text: "Todos os pedidos, de todos os canais, em ordem." },
  { icon: Tablet, title: "Modo Balcão", text: "Tela grande e toque fácil no tablet da cozinha." },
  { icon: Printer, title: "Comanda de 80 mm", text: "Impressão direto do painel, sem programa extra." },
  { icon: Layers, title: "Complementos", text: "Tamanhos, adicionais e observações do jeito certo." },
  { icon: Tag, title: "Promoções", text: "Preço de oferta por produto e por período." },
  { icon: Users, title: "Clientes unificados", text: "Quem pede no site e no iFood, numa lista só." },
  { icon: BarChart3, title: "Relatórios", text: "Mais vendidos, horários de pico e ticket médio." },
  { icon: Bike, title: "Retirada e entrega", text: "Taxa de entrega por faixa de distância em km." },
];
const benefitsPhone: [string, typeof Bell][] = [
  ["Aceite e acompanhe pedidos de onde estiver", Bell],
  ["Abra e feche a loja em todos os canais com um toque", ToggleLeft],
  ["Veja quanto vendeu hoje em segundos", BarChart3],
];
const liveNotes: [typeof Bell, string][] = [
  [Bell, "Alerta sonoro"],
  [Timer, "Cronômetro de preparo"],
  [Printer, "Comanda de 80 mm"],
  [ShoppingBag, "Origem de cada pedido"],
];

export function LandingPage({ perguntas }: { perguntas?: [string, string][] }) {
  const [period, setPeriod] = useState<PeriodId>("anual");
  const [channel, setChannel] = useState<keyof typeof channelDetails>("ifood");
  const [after, setAfter] = useState(true);
  const detail = channelDetails[channel];

  return (
    <div className="admin-theme min-h-dvh overflow-x-clip bg-admin-background text-admin-foreground">
      <SiteHeader />
      <main>
        {/* HERO */}
        <section className="relative pt-24 sm:pt-32">
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(60%_60%_at_80%_20%,color-mix(in_oklab,var(--admin-primary)_10%,transparent),transparent)]" />
          <div className={cn(wrap, "relative grid items-center gap-12 pb-16 lg:grid-cols-[1.05fr_.95fr] lg:pb-24")}>
            <div className="min-w-0">
              <span className="inline-flex items-center gap-2 rounded-full border border-admin-border bg-admin-card px-3 py-1.5 text-xs font-bold shadow-site">
                <span className="site-pulse size-2 rounded-full bg-admin-success" />
                Cardápio próprio + iFood num painel só
              </span>
              <h1 className="site-h1 mt-6 font-extrabold tracking-tight">
                Todos os seus pedidos.
                <br />
                <span className="text-admin-primary">Uma fila só.</span>
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-8 text-admin-muted-foreground">
                Cardápio próprio, iFood e balcão chegando no mesmo painel, com alerta sonoro e cronômetro de preparo. Sem instalar nada.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button asChild className="h-14 rounded-xl px-7 text-base font-bold">
                  <Link href={HREF_ASSINAR} className="no-underline">
                    Assinar agora <ArrowRight />
                  </Link>
                </Button>
                <Button asChild variant="outline" className="h-14 rounded-xl px-7 text-base font-bold">
                  <a href="#planos" className="no-underline">Ver planos</a>
                </Button>
              </div>
              <p className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-admin-muted-foreground">
                {["Pix e cartão na sua conta", "Funciona no celular"].map((t) => (
                  <span key={t} className="flex items-center gap-1.5">
                    <Check className="size-4 text-admin-success" />
                    {t}
                  </span>
                ))}
              </p>
            </div>
            <ChannelConvergence />
          </div>
        </section>

        {/* PROVAS */}
        <section aria-label="Garantias" className="border-y border-admin-border bg-admin-card">
          <div className={cn(wrap, "grid grid-cols-2 gap-px lg:grid-cols-4")}>
            {proofs.map((p) => (
              <div key={p.text} className="flex min-h-20 items-center gap-3 py-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-admin-primary-soft text-admin-primary">
                  <p.icon className="size-5" />
                </span>
                <span className="text-sm leading-5 font-bold">{p.text}</span>
              </div>
            ))}
          </div>
        </section>

        {/* ANTES x DEPOIS */}
        <section className="py-20 sm:py-28">
          <div className={wrap}>
            <SectionHeading center eyebrow="Antes x depois" title="A diferença aparece no primeiro pico." />
            <div className="mt-8 flex justify-center md:hidden">
              <div role="tablist" className="inline-flex rounded-xl border border-admin-border bg-admin-card p-1">
                {([["Antes", false], ["Depois", true]] as const).map(([l, v]) => (
                  <button
                    key={l}
                    role="tab"
                    aria-selected={after === v}
                    onClick={() => setAfter(v)}
                    className={cn("min-h-11 rounded-lg px-6 text-sm font-bold", after === v ? "bg-admin-primary text-admin-primary-foreground" : "text-admin-muted-foreground")}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-8 grid gap-6 md:mt-12 md:grid-cols-2">
              <div className={cn(after && "hidden md:block")}>
                <p className="mb-3 text-sm font-extrabold tracking-wide text-admin-muted-foreground uppercase">Antes</p>
                <BeforeScene />
              </div>
              <div className={cn(!after && "hidden md:block")}>
                <p className="mb-3 text-sm font-extrabold tracking-wide text-admin-primary uppercase">Depois, com MesaViva</p>
                <AfterScene />
              </div>
            </div>
          </div>
        </section>

        {/* CENTRALIZAÇÃO */}
        <section id="recursos" className="scroll-mt-20 bg-admin-ink py-20 text-admin-ink-foreground sm:py-28">
          <div className={cn(wrap, "grid items-center gap-12 lg:grid-cols-2")}>
            <div className="min-w-0">
              <SectionHeading dark eyebrow="O diferencial" title="Um painel. Todos os canais." text="É raro achar um sistema que junte tudo. A MesaViva junta: escolha um canal e veja o que entra na sua fila." />
              <div role="tablist" aria-label="Canais" className="mt-8 grid grid-cols-3 gap-2">
                {(Object.keys(channelDetails) as (keyof typeof channelDetails)[]).map((k) => {
                  const c = channelDetails[k];
                  return (
                    <button
                      key={k}
                      role="tab"
                      aria-selected={channel === k}
                      onClick={() => setChannel(k)}
                      className={cn(
                        "flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-xl border p-2 text-center text-xs font-bold transition-colors sm:text-sm",
                        channel === k
                          ? "border-admin-primary bg-admin-primary text-admin-primary-foreground"
                          : "border-admin-ink-foreground/15 text-admin-ink-muted hover:text-admin-ink-foreground",
                      )}
                    >
                      <c.icon className="size-5" />
                      {c.label}
                    </button>
                  );
                })}
              </div>
              <ul className="mt-6 grid gap-3" aria-live="polite">
                {detail.points.map((p) => (
                  <li key={p} className="flex items-start gap-3 text-base">
                    <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-admin-success text-white">
                      <Check className="size-3.5" />
                    </span>
                    {p}
                  </li>
                ))}
              </ul>
              <p className="mt-8 rounded-xl border border-dashed border-admin-ink-foreground/20 p-4 text-sm text-admin-ink-muted">Mais plataformas em breve, chegando à mesma fila.</p>
            </div>
            <div className="min-w-0 rounded-3xl bg-admin-background p-4 text-admin-foreground sm:p-6">
              <ChannelConvergence />
              <div className="mt-5 grid grid-cols-2 gap-2 text-xs font-bold sm:grid-cols-4">
                {["Fila", "Status da loja", "Cardápio", "Clientes"].map((t) => (
                  <span key={t} className="rounded-lg bg-admin-muted px-2 py-2 text-center">
                    {t} unificado
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* PAINEL AO VIVO */}
        <section className="py-20 sm:py-28">
          <div className={wrap}>
            <SectionHeading center eyebrow="Painel ao vivo" title="Bateu o olho, sabe o que fazer." text="Origem de cada pedido, tempo correndo e alerta quando chega um novo. O balcão inteiro em uma tela." />
            <div className="relative mx-auto mt-12 max-w-5xl">
              <LivePanelMockup />
              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {liveNotes.map(([Icon, t]) => (
                  <div key={t} className="flex items-center gap-2 rounded-xl border border-admin-border bg-admin-card p-3 text-sm font-bold shadow-site">
                    <Icon className="size-4 shrink-0 text-admin-primary" />
                    {t}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 4 PASSOS */}
        <section className="border-y border-admin-border bg-admin-card py-20 sm:py-28">
          <div className={wrap}>
            <SectionHeading eyebrow="Do pedido à retirada" title="Quatro passos. Zero papelzinho." />
            <ol className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((s, i) => (
                <li key={s.title} className="relative rounded-2xl border border-admin-border bg-admin-background p-6">
                  <div className="flex items-center justify-between">
                    <span className="grid size-11 place-items-center rounded-xl bg-admin-primary text-admin-primary-foreground">
                      <s.icon className="size-5" />
                    </span>
                    <span className="text-3xl font-extrabold text-admin-muted-foreground/30">0{i + 1}</span>
                  </div>
                  <h3 className="mt-6 text-lg font-extrabold">{s.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-admin-muted-foreground">{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* RECURSOS */}
        <section className="py-20 sm:py-28">
          <div className={wrap}>
            <SectionHeading eyebrow="Recursos" title="Tudo que o balcão precisa." text="Sem módulo escondido. O que está aqui, funciona hoje." />
            <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-admin-border bg-admin-border sm:grid-cols-2 lg:grid-cols-4">
              {features.map((f) => (
                <article key={f.title} className="bg-admin-card p-6">
                  <f.icon className="size-6 text-admin-primary" />
                  <h3 className="mt-5 font-extrabold">{f.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-admin-muted-foreground">{f.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* O QUE MUDA (antes "Soa familiar?"): em tom positivo, longe do topo pra não parecer que o sistema é bagunçado */}
        <section className="border-y border-admin-border bg-admin-card py-20 sm:py-28">
          <div className={wrap}>
            <SectionHeading eyebrow="O que muda" title="Menos correria. Mais controle." text="O que costuma tirar o sono de quem vende por vários canais, resolvido num lugar só." />
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {pains.map((p) => (
                <article key={p.title} className="rounded-2xl border border-admin-border bg-admin-background p-6">
                  <span className="grid size-11 place-items-center rounded-xl bg-admin-primary-soft text-admin-primary">
                    <p.icon className="size-5" />
                  </span>
                  <h3 className="mt-5 text-lg font-extrabold">{p.fix}</h3>
                  <p className="mt-2 border-t border-admin-border pt-3 text-sm text-admin-muted-foreground">{p.title}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* CELULAR */}
        <section className="bg-admin-primary-soft/60 py-20 sm:py-28">
          <div className={cn(wrap, "grid items-center gap-12 lg:grid-cols-2")}>
            <div className="order-2 lg:order-1">
              <PhoneScreen />
            </div>
            <div className="order-1 min-w-0 lg:order-2">
              <SectionHeading eyebrow="No bolso" title="O painel inteiro no seu celular." text="Saiu para buscar mercadoria? A fila vai junto. Nada para instalar: abre no navegador." />
              <ul className="mt-8 grid gap-4">
                {benefitsPhone.map(([t, Icon]) => (
                  <li key={t} className="flex items-center gap-3 font-semibold">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-admin-card text-admin-primary shadow-site">
                      <Icon className="size-5" />
                    </span>
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* PLANOS */}
        <section id="planos" className="scroll-mt-20 border-t border-admin-border bg-admin-card py-20 sm:py-28">
          <div className={wrap}>
            <SectionHeading center eyebrow="Planos" title="Escolha o ritmo da sua operação." text="Todos os planos incluem iFood, cardápio próprio e Pix e cartão. Valores ilustrativos." />
            <div className="mt-8 flex justify-center">
              <BillingToggle value={period} onChange={setPeriod} />
            </div>
            <div className="mt-12 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
              {planos.map((p) => (
                <PlanCard key={p.id} plano={p} periodo={period} />
              ))}
            </div>
            <div className="mt-20">
              <h3 className="mb-6 text-2xl font-extrabold">Compare os planos</h3>
              <PlanComparison />
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="duvidas" className="scroll-mt-20 py-20 sm:py-28">
          <div className={cn(wrap, "grid gap-10 lg:grid-cols-[.7fr_1.3fr]")}>
            <div>
              <SectionHeading eyebrow="Dúvidas" title="Antes de começar." />
              <p className="mt-4 flex items-center gap-2 text-sm text-admin-muted-foreground">
                <MessageCircle className="size-4" />
                Ficou alguma? Fale com a gente depois de assinar.
              </p>
            </div>
            <FaqAccordion perguntas={perguntas} />
          </div>
        </section>

        {/* CTA FINAL */}
        <section className="px-4 pb-20 sm:px-8 sm:pb-28">
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-admin-primary px-6 py-14 text-center text-admin-primary-foreground sm:px-12 sm:py-20">
            <Utensils aria-hidden className="absolute -top-6 -right-6 size-40 opacity-10" />
            <CreditCard aria-hidden className="absolute -bottom-8 -left-6 size-40 opacity-10" />
            <h2 className="site-h2 relative mx-auto max-w-3xl font-extrabold tracking-tight">Seu próximo pico pode ser organizado.</h2>
            <p className="relative mx-auto mt-4 max-w-xl text-lg text-white/80">Assine hoje e veja todos os seus pedidos chegando numa fila só.</p>
            <div className="relative mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <Button asChild className="h-14 rounded-xl bg-white px-8 text-base font-bold text-admin-primary hover:bg-white/90">
                <Link href={HREF_ASSINAR} className="no-underline">
                  Assinar agora <ArrowRight />
                </Link>
              </Button>
              <Button asChild variant="ghost" className="h-14 rounded-xl px-8 text-base font-bold text-white hover:bg-white/10">
                <Link href="/mesaviva/entrar" className="no-underline">Já sou cliente</Link>
              </Button>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
