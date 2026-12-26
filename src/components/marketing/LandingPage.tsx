"use client";

// Home do site de venda da TeiFood (/mesaviva): a operação inteira num lugar só, com IA.
// Só promete o que o sistema faz hoje (nada de nota fiscal, robô de WhatsApp, 99Food ou planos).
import type { ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight, BarChart3, Bell, Bike, Boxes, ClipboardList, CreditCard, Link2, MessageCircle, Mic, MonitorSmartphone,
  PenLine, Percent, Printer, QrCode, ShieldCheck, Smartphone, Sparkles, ToggleLeft, Users, Utensils, Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { cn } from "@/lib/cn";
import { SiteFooter, SiteHeader } from "./SiteHeader";
import { AssistenteDemo } from "./AssistenteDemo";
import { ChannelConvergence, LivePanelMockup, PhoneScreen } from "./Visuals";
import { FaqAccordion } from "./Pricing";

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
  { icon: ClipboardList, text: "Cardápio, iFood e balcão numa fila só" },
  { icon: Sparkles, text: "Assistente de IA dentro do painel" },
  { icon: QrCode, text: "Pix e cartão direto na sua conta" },
  { icon: MonitorSmartphone, text: "Sem instalar nada" },
];
/** O que fica centralizado: só o que o painel faz hoje. */
const areas = [
  { icon: ClipboardList, title: "Pedidos e cozinha", text: "Fila em tempo real, alerta sonoro, cronômetro de preparo e comanda de 80 mm.", destaque: true },
  { icon: Link2, title: "Seu cardápio online", text: "Link e QR da loja, com tamanhos, adicionais, Pix e cartão." },
  { icon: Wallet, title: "Caixa", text: "Venda no balcão, fiado e fechamento do dia." },
  { icon: Boxes, title: "Estoque", text: "Saldo de produtos e ingredientes, com ficha técnica." },
  { icon: Bike, title: "Entregas", text: "Taxa por distância e rastreio ao vivo da sua entrega." },
  { icon: Users, title: "Clientes", text: "Site e iFood numa lista só, com fidelidade e avaliações." },
  { icon: Percent, title: "Promoções e margem", text: "Simule a oferta antes e veja o resultado depois." },
  { icon: BarChart3, title: "Relatórios e financeiro", text: "Mais vendidos, horários de pico e resultado por canal." },
];
const iaExtras = [
  { icon: Mic, title: "Fale ou digite", text: "Mande um áudio no meio da correria." },
  { icon: ShieldCheck, title: "Preço só com o seu toque", text: "O que mexe em valor ou horário pede confirmação." },
  { icon: PenLine, title: "Legenda de post pronta", text: "A IA escreve o texto da sua divulgação." },
];
const steps = [
  { icon: Smartphone, title: "O pedido chega", text: "Do seu link, do QR, do iFood ou lançado no balcão." },
  { icon: Bell, title: "A cozinha é avisada", text: "Alerta sonoro, origem do pedido e comanda impressa." },
  { icon: Bike, title: "Sai para o cliente", text: "Retirada ou entrega, com aviso e acompanhamento." },
  { icon: Wallet, title: "O dia fecha sem planilha", text: "Feche o caixa e veja o resultado do dia no mesmo painel." },
];
const benefitsPhone: [string, typeof Bell][] = [
  ["Acompanhe os pedidos de onde estiver", Bell],
  ["Abra e feche seu cardápio com um toque", ToggleLeft],
  ["Veja quanto vendeu hoje em segundos", BarChart3],
];

// número do atendimento (com DDI), definido no ambiente; vazio esconde os botões
const whatsapp = (process.env.NEXT_PUBLIC_CONTATO_WHATSAPP ?? "").replace(/\D/g, "");

function BotaoWhatsapp({ className }: { className?: string }) {
  if (!whatsapp) return null;
  return (
    <Button asChild variant="ghost" className={cn("h-12 rounded-[7px] px-6 font-bold", className)}>
      <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer" className="no-underline">
        <MessageCircle /> Falar no WhatsApp
      </a>
    </Button>
  );
}

export function LandingPage({ perguntas }: { perguntas?: [string, string][] }) {
  return (
    <div className="admin-theme min-h-dvh overflow-x-clip bg-admin-background text-admin-foreground">
      <SiteHeader />
      <main>
        {/* HERO */}
        <section className="bg-navy pt-[120px] pb-16 text-white sm:pt-[136px] sm:pb-24">
          <div className={cn(wrap, "text-center")}>
            <p className="inline-flex items-center gap-2 rounded-full border border-white/25 px-3 py-1.5 text-xs font-bold">
              <Sparkles className="size-3.5 text-destaque" aria-hidden />
              Gestão de pedidos com inteligência artificial
            </p>
            <h1 className="mx-auto mt-6 max-w-4xl text-[34px] leading-[1.08] font-extrabold tracking-tight text-balance sm:text-[56px]">
              Sua operação inteira num lugar só.
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-white/80 sm:text-lg">
              Cardápio próprio, iFood, balcão, cozinha, caixa, estoque, entregas e clientes no mesmo painel. E um assistente de IA para fazer por você.
            </p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <Button asChild variant="aceitar" className="h-12 rounded-[7px] px-6 font-bold">
                <a href="#ia" className="no-underline">
                  Ver a IA em ação <ArrowRight />
                </a>
              </Button>
              <BotaoWhatsapp className="border border-white/40 text-white hover:bg-white/10 hover:text-white" />
              <Button asChild variant="ghost" className="h-12 rounded-[7px] border border-white/40 px-6 font-bold text-white hover:bg-white/10 hover:text-white">
                <Link href="/mesaviva/entrar" className="no-underline">Já sou cliente</Link>
              </Button>
            </div>
            <div className="mx-auto mt-12 max-w-4xl text-left text-admin-foreground">
              <LivePanelMockup />
              <p className="mt-3 text-center text-xs text-white/70">Tela de exemplo, com pedidos fictícios.</p>
            </div>
          </div>
        </section>

        {/* PROVAS */}
        <section aria-label="Em resumo" className="border-b border-admin-border bg-admin-card">
          <div className={cn(wrap, "grid grid-cols-2 gap-x-4 py-3 lg:grid-cols-4")}>
            {proofs.map((p) => (
              <div key={p.text} className="flex min-h-14 items-center gap-2.5 py-2">
                <p.icon className="size-5 shrink-0 text-destaque" />
                <span className="text-sm leading-5 font-bold">{p.text}</span>
              </div>
            ))}
          </div>
        </section>

        {/* CENTRALIZAÇÃO */}
        <section id="recursos" className="scroll-mt-20 py-16 sm:py-24">
          <div className={wrap}>
            <SectionHeading center eyebrow="Tudo centralizado" title="Chega de um sistema para cada coisa." text="Pedidos, cozinha, caixa, estoque, clientes e relatórios no mesmo painel." />
            <div className="mt-10 grid items-center gap-8 lg:grid-cols-[.85fr_1.15fr]">
              <div className="min-w-0 rounded-mv bg-coluna p-4 sm:p-6">
                <ChannelConvergence />
              </div>
              <ul className="grid min-w-0 gap-3 sm:grid-cols-2">
                {areas.map((a) => (
                  <li key={a.title} className={cn("rounded-mv border p-4 shadow-site", a.destaque ? "border-navy bg-navy text-white sm:col-span-2" : "border-admin-border bg-admin-card")}>
                    <a.icon className="size-5 text-destaque" aria-hidden />
                    <h3 className="mt-3 text-base font-extrabold">{a.title}</h3>
                    <p className={cn("mt-1 text-sm leading-6", a.destaque ? "text-white/80" : "text-admin-muted-foreground")}>{a.text}</p>
                  </li>
                ))}
                <li className="flex items-center gap-2 rounded-mv border border-dashed border-admin-border p-4 text-sm text-admin-muted-foreground sm:col-span-2">
                  <Printer className="size-4 shrink-0" aria-hidden />
                  Impressora térmica, pelo navegador ou direto com o QZ Tray.
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* IA */}
        <section id="ia" className="scroll-mt-16 bg-navy py-16 text-white sm:py-24">
          <div className={cn(wrap, "grid items-start gap-12 lg:grid-cols-2")}>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-white/70">Inteligência artificial</p>
              <h2 className="mt-2 text-[28px] leading-tight font-extrabold tracking-tight text-balance sm:text-[38px]">Peça. O assistente faz.</h2>
              <p className="mt-3 max-w-lg leading-7 text-white/80">Sem procurar menu no meio do pico: diga o que precisa e ele resolve dentro da sua loja. Toque num exemplo.</p>
              <ul className="mt-8 grid gap-5">
                {iaExtras.map((x) => (
                  <li key={x.title} className="flex gap-4">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white/10">
                      <x.icon className="size-5" aria-hidden />
                    </span>
                    <div>
                      <h3 className="font-extrabold">{x.title}</h3>
                      <p className="text-sm leading-6 text-white/70">{x.text}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            <AssistenteDemo />
          </div>
        </section>

        {/* 4 PASSOS */}
        <section className="border-b border-admin-border bg-admin-card py-16 sm:py-24">
          <div className={wrap}>
            <SectionHeading eyebrow="Um pedido, do começo ao fim" title="Quatro passos. Zero papelzinho." />
            <ol className="mt-10 grid lg:grid-cols-4">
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

        {/* CELULAR */}
        <section className="py-16 sm:py-24">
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

        {/* FAQ */}
        <section id="duvidas" className="scroll-mt-20 py-12 sm:py-16">
          <div className={cn(wrap, "grid gap-10 lg:grid-cols-[.7fr_1.3fr]")}>
            <div>
              <SectionHeading eyebrow="Dúvidas" title="Antes de começar." />
            </div>
            <FaqAccordion perguntas={perguntas} />
          </div>
        </section>

        {/* CTA FINAL */}
        <section className="px-4 pb-12 sm:px-6 sm:pb-16">
          <div className="mv-navy relative mx-auto max-w-[1072px] overflow-hidden rounded-[14px] bg-navy px-6 py-12 text-center text-white sm:px-12 sm:py-16">
            <Utensils aria-hidden className="absolute -top-6 -right-6 size-40 opacity-10" />
            <CreditCard aria-hidden className="absolute -bottom-8 -left-6 size-40 opacity-10" />
            <h2 className="relative mx-auto max-w-3xl text-[28px] leading-tight font-extrabold tracking-tight text-balance sm:text-[38px]">Centralize sua operação com a TeiFood.</h2>
            <p className="relative mx-auto mt-3 max-w-xl text-base text-white/80">Menos telas, menos papel, mais controle no horário de pico.</p>
            <div className="relative mt-7 flex flex-col justify-center gap-3 sm:flex-row">
              <BotaoWhatsapp className="bg-destaque-solido text-white hover:bg-destaque-solido/90 hover:text-white" />
              <Button asChild variant="ghost" className="h-12 rounded-[7px] bg-white px-8 font-bold text-navy hover:bg-creme">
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
