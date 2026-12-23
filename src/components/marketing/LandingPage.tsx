"use client";

// Home do site de vendas da MesaViva (/mesaviva): conceito "Todos os seus pedidos. Uma fila só."
// Desenhada no Lovable (projeto "Restaurant Hub") e portada em 2026-10-01. Só promete o que o
// sistema faz hoje: cardápio próprio com Pix/cartão, iFood, balcão, retirada e entrega própria.
import { MarcaIfood } from "./MarcaIfood";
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
  return <p className={cn("inline-block rounded-md bg-acao-suave px-2 py-0.5 text-sm font-extrabold text-acao", className)}>{children}</p>;
}

function SectionHeading({ eyebrow, title, text, center }: { eyebrow: string; title: ReactNode; text?: string; center?: boolean }) {
  return (
    <div className={cn("max-w-2xl", center && "mx-auto text-center")}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="mt-2 text-2xl leading-tight font-extrabold tracking-tight sm:text-[28px]">{title}</h2>
      {text && <p className="mt-2 text-[15px] leading-6 text-admin-muted-foreground">{text}</p>}
    </div>
  );
}

const wrap = "mx-auto max-w-[1120px] px-4 sm:px-6";

const proofs = [
  { icon: QrCode, text: "Pix e cartão direto na sua conta" },
  { icon: MarcaIfood, text: "iFood na mesma fila" },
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
  ifood: { icon: MarcaIfood, label: "iFood", points: ["Pedidos entram sozinhos na fila", "Cardápio importado, sem redigitar", "Loja abre e fecha junto", "Chat com o cliente pelo painel"] },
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
        <section className="pt-[92px] sm:pt-[100px]">
          <div className={wrap}>
          <div className="grid items-center gap-10 rounded-[14px] border border-admin-border bg-admin-card p-[22px] text-navy shadow-site sm:p-9 lg:grid-cols-[1.05fr_.95fr]">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-2 rounded-full border border-navy/30 px-3 py-1.5 text-xs font-bold">
                <span className="site-pulse size-2 rounded-full bg-sit-pronto-suave" />
                Cardápio próprio + iFood num painel só
              </span>
              <h1 className="mt-5 text-[29px] leading-[1.12] font-extrabold tracking-tight sm:text-[39px]">
                Todos os seus pedidos.
                <br />
                Uma fila só.
              </h1>
              <p className="mt-4 max-w-xl text-base leading-7 text-admin-muted-foreground">
                Cardápio próprio, iFood e balcão chegando no mesmo painel, com alerta sonoro e cronômetro de preparo. Sem instalar nada.
              </p>
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <Button asChild variant="default" className="h-12 rounded-[7px] px-6 font-bold">
                  <Link href={HREF_ASSINAR} className="no-underline">
                    Assinar agora <ArrowRight />
                  </Link>
                </Button>
                <Button asChild variant="ghost" className="h-12 rounded-[7px] border border-navy/40 px-6 font-bold text-navy hover:bg-white/60">
                  <a href="#planos" className="no-underline">Ver planos</a>
                </Button>
              </div>
              <p className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-admin-muted-foreground">
                {["Pix e cartão na sua conta", "Funciona no celular"].map((t) => (
                  <span key={t} className="flex items-center gap-1.5">
                    <Check className="size-4 text-sit-pronto" />
                    {t}
                  </span>
                ))}
              </p>
            </div>
            <ChannelConvergence />
          </div>
          </div>
        </section>

        {/* PROVAS */}
        <section aria-label="Garantias" className="pt-4">
          <div className={wrap}>
          <div className="grid grid-cols-2 gap-x-4 rounded-mv border border-admin-border bg-admin-card px-4 py-2 shadow-site lg:grid-cols-4">
            {proofs.map((p) => (
              <div key={p.text} className="flex min-h-14 items-center gap-2.5 py-2">
                <p.icon className="size-5 shrink-0" />
                <span className="text-sm leading-5 font-bold">{p.text}</span>
              </div>
            ))}
          </div>
          </div>
        </section>

        {/* ANTES x DEPOIS */}
        <section className="py-12 sm:py-16">
          <div className={wrap}>
            <SectionHeading center eyebrow="Antes x depois" title="A diferença aparece no primeiro pico." />
            <div className="mt-8 flex justify-center md:hidden">
              <div role="tablist" className="inline-flex rounded-[9px] border border-admin-border bg-admin-card p-1">
                {([["Antes", false], ["Depois", true]] as const).map(([l, v]) => (
                  <button
                    key={l}
                    role="tab"
                    aria-selected={after === v}
                    onClick={() => setAfter(v)}
                    className={cn("min-h-11 rounded-[7px] px-6 text-sm font-bold", after === v ? "bg-mv-primario text-white" : "text-admin-muted-foreground")}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-6 grid gap-4 md:mt-8 md:grid-cols-2">
              <div className={cn(after && "hidden md:block")}>
                <p className="mb-3 text-sm font-extrabold text-admin-muted-foreground">Antes</p>
                <BeforeScene />
              </div>
              <div className={cn(!after && "hidden md:block")}>
                <p className="mb-3 text-sm font-extrabold">Depois, com MesaViva</p>
                <AfterScene />
              </div>
            </div>
          </div>
        </section>

        {/* CENTRALIZAÇÃO */}
        <section id="recursos" className="scroll-mt-20 border-y border-admin-border bg-admin-card py-12 sm:py-16">
          <div className={cn(wrap, "grid items-center gap-12 lg:grid-cols-2")}>
            <div className="min-w-0">
              <SectionHeading eyebrow="O diferencial" title="Um painel. Todos os canais." text="É raro achar um sistema que junte tudo. A MesaViva junta: escolha um canal e veja o que entra na sua fila." />
              <div role="tablist" aria-label="Canais" className="mt-8 grid grid-cols-3 gap-1 rounded-mv bg-admin-muted p-1">
                {(Object.keys(channelDetails) as (keyof typeof channelDetails)[]).map((k) => {
                  const c = channelDetails[k];
                  return (
                    <button
                      key={k}
                      role="tab"
                      aria-selected={channel === k}
                      onClick={() => setChannel(k)}
                      className={cn(
                        "flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-[9px] p-2 text-center text-xs font-bold transition-colors sm:text-sm",
                        channel === k
                          ? "bg-mv-primario text-white"
                          : "text-admin-muted-foreground hover:text-admin-foreground",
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
                    <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-admin-success-soft text-admin-success">
                      <Check className="size-3.5" />
                    </span>
                    {p}
                  </li>
                ))}
              </ul>
              <p className="mt-8 rounded-xl border border-dashed border-admin-border p-4 text-sm text-admin-muted-foreground">Mais plataformas em breve, chegando à mesma fila.</p>
            </div>
            <div className="min-w-0 rounded-mv bg-coluna p-4 sm:p-6">
              <ChannelConvergence />
              <div className="mt-5 grid grid-cols-2 gap-2 text-xs font-bold sm:grid-cols-4">
                {["Fila", "Status da loja", "Cardápio", "Clientes"].map((t) => (
                  <span key={t} className="rounded-lg border border-admin-border bg-admin-card px-2 py-2 text-center">
                    {t} unificado
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* PAINEL AO VIVO */}
        <section className="py-12 sm:py-16">
          <div className={wrap}>
            <SectionHeading center eyebrow="Painel ao vivo" title="Bateu o olho, sabe o que fazer." text="Origem de cada pedido, tempo correndo e alerta quando chega um novo. O balcão inteiro em uma tela." />
            <div className="relative mx-auto mt-8 max-w-5xl">
              <LivePanelMockup />
              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {liveNotes.map(([Icon, t]) => (
                  <div key={t} className="flex items-center gap-2 rounded-mv border border-admin-border bg-admin-card p-3 text-sm font-bold shadow-site">
                    <Icon className="size-4 shrink-0" />
                    {t}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 4 PASSOS */}
        <section className="border-y border-admin-border bg-admin-card py-12 sm:py-16">
          <div className={wrap}>
            <SectionHeading eyebrow="Do pedido à retirada" title="Quatro passos. Zero papelzinho." />
            <ol className="mt-8 grid lg:grid-cols-4">
              {steps.map((s, i) => (
                <li key={s.title} className="relative flex gap-4 pb-8 last:pb-0 lg:block lg:pr-8 lg:pb-0">
                  {/* fio que liga os passos: em pé no celular, deitado no computador */}
                  {i < steps.length - 1 && <span aria-hidden className="absolute top-11 bottom-0 left-[21px] w-0.5 bg-admin-border lg:top-[21px] lg:right-0 lg:bottom-auto lg:left-11 lg:h-0.5 lg:w-auto" />}
                  <span className="relative grid size-11 shrink-0 place-items-center rounded-full bg-mv-primario text-base font-extrabold text-white">{i + 1}</span>
                  <div className="min-w-0 lg:mt-5">
                    <h3 className="flex items-center gap-2 text-lg font-extrabold">
                      <s.icon className="size-5 shrink-0" />
                      {s.title}
                    </h3>
                    <p className="mt-2 text-sm leading-6 text-admin-muted-foreground">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* RECURSOS */}
        <section className="py-12 sm:py-16">
          <div className={wrap}>
            <div className="grid gap-10 lg:grid-cols-[.7fr_1.3fr]">
              <SectionHeading eyebrow="Recursos" title="Tudo que o balcão precisa." text="Sem módulo escondido. O que está aqui, funciona hoje." />
              <div className="grid content-start gap-x-8 sm:grid-cols-2">
                {features.map((f) => (
                  <article key={f.title} className="flex gap-4 border-t border-admin-border py-5">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-admin-border bg-admin-card">
                      <f.icon className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-extrabold">{f.title}</h3>
                      <p className="mt-1 text-sm leading-6 text-admin-muted-foreground">{f.text}</p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* O QUE MUDA (antes "Soa familiar?"): em tom positivo, longe do topo pra não parecer que o sistema é bagunçado */}
        <section className="border-y border-admin-border bg-admin-card py-12 sm:py-16">
          <div className={wrap}>
            <SectionHeading eyebrow="O que muda" title="Menos correria. Mais controle." text="O que costuma tirar o sono de quem vende por vários canais, resolvido num lugar só." />
            <ul className="mt-10 grid gap-x-10 md:grid-cols-2">
              {pains.map((p) => (
                <li key={p.title} className="flex gap-4 border-t border-admin-border py-5">
                  <p.icon className="mt-1 size-5 shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-lg leading-6 font-extrabold">{p.fix}</h3>
                    <p className="mt-1 text-sm text-admin-muted-foreground">{p.title}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* CELULAR */}
        <section className="py-12 sm:py-16">
          <div className={cn(wrap, "grid items-center gap-12 lg:grid-cols-2")}>
            <div className="order-2 lg:order-1">
              <PhoneScreen />
            </div>
            <div className="order-1 min-w-0 lg:order-2">
              <SectionHeading eyebrow="No bolso" title="O painel inteiro no seu celular." text="Saiu para buscar mercadoria? A fila vai junto. Nada para instalar: abre no navegador." />
              <ul className="mt-8 grid gap-4">
                {benefitsPhone.map(([t, Icon]) => (
                  <li key={t} className="flex items-center gap-3 font-semibold">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-admin-border bg-admin-card">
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
        <section id="planos" className="scroll-mt-20 border-t border-admin-border bg-admin-card py-12 sm:py-16">
          <div className={wrap}>
            <SectionHeading center eyebrow="Planos" title="Escolha o ritmo da sua operação." text="Todos os planos incluem iFood, cardápio próprio e Pix e cartão. Valores ilustrativos." />
            <div className="mt-6 flex justify-center">
              <BillingToggle value={period} onChange={setPeriod} />
            </div>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {planos.map((p) => (
                <PlanCard key={p.id} plano={p} periodo={period} />
              ))}
            </div>
            <div className="mt-12">
              <h3 className="mb-4 text-xl font-extrabold">Compare os planos</h3>
              <PlanComparison />
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="duvidas" className="scroll-mt-20 py-12 sm:py-16">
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
        <section className="px-4 pb-12 sm:px-6 sm:pb-16">
          <div className="mv-navy relative mx-auto max-w-[1072px] overflow-hidden rounded-[14px] bg-navy px-6 py-10 text-center text-white sm:px-12 sm:py-12">
            <Utensils aria-hidden className="absolute -top-6 -right-6 size-40 opacity-10" />
            <CreditCard aria-hidden className="absolute -bottom-8 -left-6 size-40 opacity-10" />
            <h2 className="relative mx-auto max-w-3xl text-2xl leading-tight font-extrabold tracking-tight sm:text-[28px]">Seu próximo pico pode ser organizado.</h2>
            <p className="relative mx-auto mt-3 max-w-xl text-base text-white/80">Assine hoje e veja todos os seus pedidos chegando numa fila só.</p>
            <div className="relative mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <Button asChild variant="ghost" className="h-12 rounded-[7px] bg-white px-8 font-bold text-navy hover:bg-creme">
                <Link href={HREF_ASSINAR} className="no-underline">
                  Assinar agora <ArrowRight />
                </Link>
              </Button>
              <Button asChild variant="ghost" className="h-12 rounded-[7px] border border-white/40 px-8 font-bold text-white hover:bg-white/10 hover:text-white">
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
