"use client";

// Home do site de venda da TeiFood (/mesaviva).
import Image from "next/image";
import Link from "next/link";
import { MapPin, PhoneOff, Smartphone } from "lucide-react";
import { Hero } from "./Hero";
import { Analytics } from "./Analytics";
import { Fidelidade } from "./Fidelidade";
import { BarraWhatsapp, BotaoWhatsapp } from "./Pecas";
import { FaqAccordion } from "./Pricing";
import { SiteFooter, SiteHeader } from "./SiteHeader";
import { Rastreio } from "./Rastreio";
import { Atendente } from "./Atendente";
import { Recursos } from "./Recursos";
import { cn } from "@/lib/cn";
import balcao from "../../../public/vitrine/bastidor/balcao-noite.webp";

const wrap = "mx-auto max-w-[1120px]";
// cada assunto é um painel arredondado sobre o fundo claro
const painel = "mv-painel mx-3 scroll-mt-24 rounded-[32px] px-5 py-10 sm:px-10 sm:py-12";
const h2 = "text-[30px] leading-[1.08] font-extrabold tracking-tight text-balance sm:text-[40px]";
const apoio = "mt-4 text-base leading-7 text-admin-muted-foreground sm:text-lg sm:leading-8";

export function LandingPage({ perguntas }: { perguntas?: [string, string][] }) {
  return (
    <div className="admin-theme tema-cafe min-h-dvh overflow-x-clip bg-palco text-admin-foreground">
      <Analytics />
      <SiteHeader />
      <main className="grid grid-cols-1 gap-3 pb-3">
        <Hero />

        <section id="atendente" className={cn(painel, "mv-navy bg-navy text-white")}>
          <div className={wrap}>
            <Atendente />
          </div>
        </section>

        <section id="fidelidade" className={cn(painel, "bg-palco-2")}>
          <Fidelidade />
        </section>

        <section id="entrega" className={cn(painel, "bg-admin-card")}>
          <div className={cn(wrap, "grid items-center gap-8 lg:grid-cols-[.8fr_1.2fr]")}>
            <div>
              <h2 className="text-[32px] leading-[1.12] font-extrabold tracking-tight sm:text-[40px]"><span className="block">“Cadê meu pedido?”</span> <span className="block">Nunca mais.</span></h2>
              <p className={apoio}>Seu cliente vê o entregador chegando no mapa e sabe quantos minutos faltam. Igual aos grandes aplicativos, só que com a sua marca.</p>
              <ul className="mt-7 grid gap-5">
                {[
                  { Icone: PhoneOff, titulo: "Menos telefone tocando", texto: "Ele acompanha sozinho, e sua equipe segue no preparo." },
                  { Icone: MapPin, titulo: "Taxa pela distância", texto: "Com o seu motoboy ou o entregador do iFood." },
                  { Icone: Smartphone, titulo: "Nada para instalar", texto: "Seu motoboy abre um link no celular dele, e pronto." },
                ].map(({ Icone, titulo, texto }) => (
                  <li key={titulo} className="flex gap-4">
                    <Icone aria-hidden className="mt-0.5 size-6 shrink-0 text-rota" />
                    <span>
                      <b className="block text-lg leading-6">{titulo}</b>
                      <span className="text-admin-muted-foreground">{texto}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <BotaoWhatsapp onde="meio" className="mt-8 w-full sm:w-auto" />
            </div>
            <Rastreio />
          </div>
        </section>

        <section id="recursos" className={cn(painel, "bg-palco-2 px-3 sm:px-8")}>
          <div className={wrap}>
            <div className="px-2">
              <h2 className="text-[34px] leading-[1.1] font-extrabold text-balance sm:text-[44px]">Do primeiro pedido ao fechamento do caixa</h2>
              <p className={apoio}>Um lugar só para vender, preparar, entregar e cuidar da loja.</p>
            </div>
            <Recursos />
            <div className="mt-8 flex justify-center">
              <BotaoWhatsapp onde="meio" className="w-full sm:w-auto" />
            </div>
          </div>
        </section>

        <section id="duvidas" className={cn(painel, "tf-desenhos bg-palco-2")}>
          <div className={cn(wrap, "relative")}>
            <h2 className={cn(h2, "text-center")}>Antes de começar.</h2>
            <div className="mt-6">
              <FaqAccordion perguntas={perguntas} />
            </div>
          </div>
        </section>

        <section id="fim" className="mv-navy relative isolate mx-3 overflow-hidden rounded-[32px] bg-navy text-white">
          {/* no celular a foto vem inteira em cima; no computador fica atrás, escurecida do lado do texto */}
          <Image src={balcao} alt="Atendente entregando a sacola do pedido no balcão à noite" sizes="(min-width: 1024px) 1400px, 100vw" className="aspect-[16/10] w-full object-cover object-[55%_50%] lg:absolute lg:inset-0 lg:-z-20 lg:aspect-auto lg:h-full" />
          <div aria-hidden className="absolute inset-0 -z-10 hidden bg-linear-to-r from-navy from-25% via-navy/70 via-45% to-transparent to-75% lg:block" />
          <div className={cn(wrap, "px-5 py-12 text-center sm:px-10 lg:py-16 lg:text-left")}>
            <h2 className={cn(h2, "mx-auto max-w-md lg:mx-0")}>Quer ver na sua loja?</h2>
            <p className="mx-auto mt-4 max-w-md text-white/85 lg:mx-0">Para lanchonete, hamburgueria, pizzaria, food truck e restaurante.</p>
            <div className="mt-8 flex flex-col items-center gap-3 lg:items-start">
              <BotaoWhatsapp onde="fim" className="w-full sm:w-auto" />
              <Link href="/mesaviva/entrar" className="flex min-h-11 items-center font-bold text-white underline underline-offset-4">Já sou cliente</Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
      <BarraWhatsapp />
    </div>
  );
}
