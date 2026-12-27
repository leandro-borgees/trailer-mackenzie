"use client";

// Home do site de venda da TeiFood (/mesaviva).
import Image from "next/image";
import Link from "next/link";
import { Coins, CreditCard, Gift, Heart, PhoneOff, Smartphone, SmartphoneNfc } from "lucide-react";
import { Esteira } from "./Esteira";
import { BarraWhatsapp, BotaoWhatsapp, Carimbos } from "./Pecas";
import { FaqAccordion } from "./Pricing";
import { SiteFooter, SiteHeader } from "./SiteHeader";
import { Logo } from "./Vitrine";
import { Rastreio } from "./Rastreio";
import { Atendente } from "./Atendente";
import { Recursos } from "./Recursos";
import { cn } from "@/lib/cn";
import capa from "../../../public/vitrine/fotos/capa.jpg";
import cliente from "../../../public/vitrine/fotos/fidelidade.webp";
import fachada from "../../../public/vitrine/fotos/fachada.webp";

const wrap = "mx-auto max-w-[1120px]";
// cada assunto é um painel arredondado sobre o fundo claro
const painel = "mv-painel mx-3 scroll-mt-24 rounded-[32px] px-5 py-12 sm:px-10 sm:py-16";
const h2 = "text-[30px] leading-[1.08] font-extrabold tracking-tight text-balance sm:text-[40px]";
const apoio = "mt-4 text-base leading-7 text-admin-muted-foreground sm:text-lg sm:leading-8";

export function LandingPage({ perguntas }: { perguntas?: [string, string][] }) {
  return (
    <div className="admin-theme tema-cafe min-h-dvh overflow-x-clip bg-palco text-admin-foreground">
      <SiteHeader />
      <main className="grid grid-cols-1 gap-3 pb-3">
        <section className="px-4 pt-[96px] pb-6 sm:px-6 sm:pt-[112px]">
          <div className="mx-auto grid max-w-[1360px] items-center gap-4 lg:grid-cols-[minmax(0,.85fr)_minmax(0,1.35fr)]">
            <div id="topo" className="scroll-mt-28">
              <h1 className="text-[42px] leading-[1.08] font-extrabold text-balance sm:text-[60px] [@media(max-height:500px)]:text-[40px]">
                Todo pedido chega à mesma fila.
              </h1>
              <p className="mt-5 max-w-md text-lg leading-8 text-admin-muted-foreground [@media(max-height:500px)]:mt-3 [@media(max-height:500px)]:leading-7">
                iFood, 99Food, seu cardápio digital e WhatsApp. Sua equipe vê o que chegou e o que preparar.
              </p>
              <BotaoWhatsapp onde="topo" className="mt-7 w-full sm:w-auto [@media(max-height:500px)]:mt-4" />
            </div>
            <Esteira className="min-w-0" />
          </div>
        </section>

        <section id="atendente" className={cn(painel, "mv-navy bg-navy text-white sm:py-20")}>
          <div className={wrap}>
            <Atendente />
          </div>
        </section>

        <section id="fidelidade" className={cn(painel, "bg-palco-2")}>
          <div className={cn(wrap, "grid gap-8 md:grid-cols-[minmax(0,1fr)_220px] md:items-center lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-16")}>
            <div className="min-w-0">
              <h2 className="text-[34px] leading-[1.1] font-extrabold text-balance sm:text-[44px] lg:text-[52px]">
                Dê um motivo pro cliente{" "}
                <span className="relative whitespace-nowrap">
                  voltar
                  <svg aria-hidden viewBox="0 0 120 12" preserveAspectRatio="none" className="absolute -bottom-2 left-0 h-3 w-full">
                    <path d="M3 9C30 3 78 2 117 6" fill="none" className="stroke-mostarda" strokeWidth="5" strokeLinecap="round" />
                  </svg>
                </span>
              </h2>
              <p className={cn(apoio, "max-w-xl")}>Você escolhe a recompensa. O cliente acompanha quanto falta para ganhar.</p>
              <div className="mt-8 grid gap-3">
                <div className="rounded-3xl bg-admin-card p-6 shadow-site">
                  <h3 className="flex items-center gap-2 text-lg font-extrabold text-balance"><Gift aria-hidden className="size-6 shrink-0 text-destaque" />Fidelidade: cada pedido vale um carimbo</h3>
                  <div className="mt-5">
                    <Carimbos />
                    <p className="mt-4 text-center text-base font-extrabold text-balance">Faltam 2 pedidos para ganhar R$ 25,00</p>
                    <p className="mt-1 text-center text-sm text-admin-muted-foreground">Exemplo: 5 pedidos em 30 dias.</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-ganho-suave p-6 text-ganho">
                  <div className="min-w-48 flex-1">
                    <h3 className="flex items-center gap-2 text-lg font-extrabold"><Coins aria-hidden className="size-6 shrink-0" />Cashback</h3>
                    <p className="mt-1 leading-7">Parte da compra vira saldo para o próximo pedido.</p>
                  </div>
                  <p className="rounded-2xl bg-admin-card px-5 py-3 text-center shadow-site">
                    <span className="block text-xs font-bold">Seu saldo (exemplo)</span>
                    <span className="block text-3xl font-extrabold tabular-nums">R$ 4,30</span>
                  </p>
                </div>
              </div>
            </div>
            {/* retrato ilustrativo: no celular vem depois da recompensa, menor */}
            <Image src={cliente} alt="Cliente sorrindo olhando o celular, com uma sacola de pedido na mão" sizes="(min-width: 1024px) 260px, (min-width: 768px) 200px, 130px" className="mx-auto h-[340px] w-auto md:h-auto md:max-h-[680px] md:max-w-full md:object-contain" />
          </div>
        </section>

        <section id="entrega" className={cn(painel, "bg-admin-card")}>
          <div className={cn(wrap, "grid items-center gap-8 lg:grid-cols-[.8fr_1.2fr]")}>
            <div>
              <h2 className="text-[32px] leading-[1.12] font-extrabold tracking-tight sm:text-[40px]"><span className="block">“Cadê meu pedido?”</span> <span className="block">Nunca mais.</span></h2>
              <p className={apoio}>Seu cliente vê o entregador chegando no mapa e sabe quantos minutos faltam. Igual aos grandes aplicativos, só que com a sua marca.</p>
              <ul className="mt-7 grid gap-5">
                {[
                  { Icone: PhoneOff, titulo: "Menos telefone tocando", texto: "Ele acompanha sozinho, e sua equipe segue no preparo." },
                  { Icone: Heart, titulo: "Cliente tranquilo volta", texto: "Quem sabe quando vai chegar espera sem estresse." },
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

        <section id="recursos" className={cn(painel, "bg-palco-2")}>
          <div className={wrap}>
            {/* faixa de abertura: no computador o título fica sobre a área livre da foto; antes disso, texto e foto separados */}
            <div className="relative overflow-hidden rounded-3xl bg-admin-card shadow-site">
              <div className="p-6 sm:p-8 lg:absolute lg:inset-y-0 lg:left-0 lg:z-10 lg:flex lg:w-[42%] lg:flex-col lg:justify-center lg:py-0 lg:pr-0 lg:pl-10">
                <h2 className="text-[34px] leading-[1.1] font-extrabold text-balance sm:text-[44px] lg:text-[46px]">Do primeiro pedido ao fechamento do caixa</h2>
                <p className="mt-4 text-base leading-7 sm:text-lg sm:leading-8">Um lugar só para vender, preparar, entregar e cuidar da loja.</p>
              </div>
              <div className="relative aspect-[7/8] w-full sm:aspect-[16/9] lg:aspect-[8/5]">
                <Image src={capa} alt="Hambúrguer com bacon, batata frita, comanda e celular sobre a bancada" fill sizes="(min-width: 1024px) 1120px, 800px" className="object-cover object-right sm:object-[50%_45%] lg:object-[50%_35%]" />
              </div>
            </div>
            <Recursos />
            <div className="mt-8 flex justify-center">
              <BotaoWhatsapp onde="meio" className="w-full sm:w-auto" />
            </div>
          </div>
        </section>

        <section id="pagamento" className={cn(painel, "bg-admin-card")}>
          <div className={wrap}>
            <h2 className={h2}>Seu cliente escolhe como pagar.</h2>
            <div className="mt-8 grid gap-3 md:grid-cols-2">
              <div className="flex flex-col rounded-3xl border border-admin-border p-6 sm:p-8">
                <h3 className="text-xl font-extrabold">Pix ou cartão pelo link</h3>
                <p className="mt-2 leading-7 text-admin-muted-foreground">Paga no celular, na hora do pedido, e ele já entra no preparo.</p>
                <div className="mt-6 flex min-h-12 flex-wrap items-center gap-6">
                  <Logo marca="pix" escala={1.5} />
                  <span className="flex items-center gap-2 font-bold">
                    <CreditCard aria-hidden className="size-9 text-destaque" /> Cartão
                  </span>
                </div>
              </div>
              <div className="flex flex-col rounded-3xl border border-admin-border p-6 sm:p-8">
                <h3 className="flex items-center gap-3 text-xl font-extrabold">
                  <SmartphoneNfc aria-hidden className="size-8 shrink-0 text-destaque" /> Na sua maquininha
                </h3>
                <p className="mt-2 leading-7 text-admin-muted-foreground">Vale na entrega ou retirada, nas bandeiras aceitas pela loja.</p>
                <div className="mt-6 flex min-h-12 flex-wrap items-center gap-6">
                  {(["vr", "pluxee", "ticket", "alelo"] as const).map((m) => (
                    <Logo key={m} marca={m} />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="duvidas" className={cn(painel, "bg-palco-2")}>
          <div className={cn(wrap, "grid gap-8 lg:grid-cols-[.7fr_1.3fr]")}>
            <h2 className={h2}>Antes de começar.</h2>
            <FaqAccordion perguntas={perguntas} />
          </div>
        </section>

        <section id="fim" className="mv-navy mx-3 rounded-[32px] bg-navy px-5 py-12 text-white sm:px-10 sm:py-16">
          <div className={cn(wrap, "grid items-center gap-8 lg:grid-cols-[.8fr_1.2fr]")}>
            <div className="text-center lg:text-left">
              <h2 className={cn(h2, "mx-auto max-w-2xl")}>Quer ver na sua loja?</h2>
              <p className="mx-auto mt-4 max-w-md text-white/80 lg:mx-0">Para lanchonete, hamburgueria, pizzaria, food truck e restaurante.</p>
              <div className="mt-8 flex flex-col items-center gap-3 lg:items-start">
                <BotaoWhatsapp onde="fim" className="w-full sm:w-auto" />
                <Link href="/mesaviva/entrar" className="flex min-h-11 items-center font-bold text-white underline underline-offset-4">Já sou cliente</Link>
              </div>
            </div>
            <Image src={fachada} alt="" sizes="(min-width: 1024px) 660px, 100vw" className="mx-auto h-auto w-full max-w-2xl" />
          </div>
        </section>
      </main>
      <SiteFooter />
      <BarraWhatsapp />
    </div>
  );
}
