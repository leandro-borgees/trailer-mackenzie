"use client";

// Home do site de venda da TeiFood (/mesaviva).
import Link from "next/link";
import { Bike, BookOpen, ChartColumn, Check, ClipboardList, Coins, CreditCard, Gift, Heart, PhoneOff, Smartphone, SmartphoneNfc, Wallet } from "lucide-react";
import { Esteira } from "./Esteira";
import { BarraWhatsapp, BotaoWhatsapp, Carimbos } from "./Pecas";
import { FaqAccordion } from "./Pricing";
import { SiteFooter, SiteHeader } from "./SiteHeader";
import { Celular, Logo } from "./Vitrine";
import { Rastreio } from "./Rastreio";
import { Atendente } from "./Atendente";
import { cn } from "@/lib/cn";
import cardapio from "../../../public/vitrine/cardapio.webp";

const wrap = "mx-auto max-w-[1120px]";
// cada assunto é um painel arredondado sobre o fundo claro
const painel = "mv-painel mx-3 scroll-mt-24 rounded-[32px] px-5 py-12 sm:px-10 sm:py-16";
const h2 = "text-[30px] leading-[1.08] font-extrabold tracking-tight text-balance sm:text-[40px]";
const apoio = "mt-4 text-base leading-7 text-admin-muted-foreground sm:text-lg sm:leading-8";

// o que o sistema faz, no formato de cartões de plano (sem preço)
const recursos = [
  { nome: "Pedidos", cor: "bg-mostarda text-navy", Icone: ClipboardList, destaque: true, itens: ["Fila única: iFood, 99Food, cardápio, WhatsApp e balcão", "Alerta sonoro no pedido novo", "Cronômetro de preparo", "Comanda impressa sozinha (80 mm)", "Modo Balcão para tablet", "Pedido por telefone"] },
  { nome: "Cardápio próprio", cor: "bg-coluna text-navy", Icone: BookOpen, itens: ["Link e QR code da sua loja", "Fotos, adicionais e complementos", "Promoções", "Abre e fecha no seu horário", "Avaliações dos clientes"] },
  { nome: "Entrega", cor: "bg-rota-suave text-rota", Icone: Bike, itens: ["Rastreio do entregador no mapa", "Taxa calculada pela distância", "Link para o seu motoboy", "Aviso de “saiu para entrega”", "Entregador do iFood quando precisar"] },
  { nome: "Pagamento e caixa", cor: "bg-ganho-suave text-ganho", Icone: Wallet, itens: ["Pix e cartão online", "Vale e dinheiro na entrega", "Venda de balcão e fiado", "Abertura e fechamento de caixa", "Cupom fiscal (NFC-e)"] },
  { nome: "Gestão", cor: "bg-coluna text-navy", Icone: ChartColumn, itens: ["Ajudante da loja por texto ou voz", "Estoque e ficha técnica", "Calculadora de preço", "Relatórios de vendas", "Finanças por canal"] },
  { nome: "Cliente que volta", cor: "bg-mostarda text-navy", Icone: Gift, itens: ["Cartão fidelidade", "Cashback", "Cupons de desconto", "Sorteios", "Posts prontos para redes sociais"] },
];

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
          <div className={wrap}>
            <h2 className={cn(h2, "max-w-2xl")}>Um motivo para pedir de novo.</h2>
            <p className={cn(apoio, "max-w-2xl")}>Você escolhe a recompensa. O cliente acompanha quanto falta para ganhar.</p>
            <div className="mt-8 grid items-stretch gap-3 md:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-3xl bg-admin-card p-6 shadow-site">
                <h3 className="flex items-center gap-2 text-xl font-extrabold"><Coins aria-hidden className="size-6 text-ganho" />Cashback</h3>
                <p className="mt-2 leading-7 text-admin-muted-foreground">Parte da compra vira saldo para o próximo pedido.</p>
                <div className="mt-5 rounded-2xl bg-ganho-suave p-5 text-ganho">
                  <p className="text-sm font-bold">Seu saldo (exemplo)</p>
                  <p className="mt-1 flex items-center gap-3 text-4xl font-extrabold tabular-nums">
                    <span className="grid size-12 place-items-center rounded-full bg-ganho text-white"><Coins aria-hidden className="size-6" /></span>
                    R$ 4,30
                  </p>
                  <p className="mt-3 text-sm">Para usar no próximo pedido.</p>
                </div>
              </div>
              <div className="rounded-3xl bg-admin-card p-6 shadow-site">
                <h3 className="flex items-center gap-2 text-xl font-extrabold"><Gift aria-hidden className="size-6 text-destaque" />Fidelidade</h3>
                <p className="mt-2 leading-7 text-admin-muted-foreground">Cada pedido vale um carimbo.</p>
                <div className="mt-5 rounded-2xl bg-coluna p-4">
                  <Carimbos />
                  <p className="mt-4 text-center text-base font-extrabold">Faltam 2 pedidos para ganhar R$ 25,00</p>
                  <p className="mt-1 text-center text-sm text-admin-muted-foreground">Exemplo: 5 pedidos em 30 dias.</p>
                </div>
              </div>
              <div className="flex justify-center rounded-3xl bg-admin-card p-5 shadow-site md:col-span-2 lg:col-span-1">
                <Celular foto={cardapio} alt="Cardápio do cliente com promoções e fidelidade" className="h-fit w-full max-w-[200px]" />
              </div>
            </div>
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
            <h2 className={cn(h2, "text-center")}>Tudo que o sistema faz.</h2>
            <p className={cn(apoio, "text-center")}>Um lugar só para vender, preparar, entregar e cuidar da loja.</p>
            <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {recursos.map(({ nome, Icone, itens, destaque, cor }) => (
                <article key={nome} className={cn("rounded-3xl border p-6 sm:p-7", destaque ? "border-navy bg-navy text-white shadow-site" : "border-admin-border bg-admin-card")}>
                  <h3 className="flex items-center gap-3 text-xl font-extrabold">
                    <span className={cn("grid size-12 shrink-0 place-items-center rounded-xl", cor)}>
                      <Icone aria-hidden className="size-6" />
                    </span>
                    {nome}
                  </h3>
                  <ul className="mt-5 grid gap-2.5">
                    {itens.map((i) => (
                      <li key={i} className="flex gap-2.5 text-[15px] leading-6">
                        <Check aria-hidden className={cn("mt-1 size-4 shrink-0", destaque ? "text-mostarda" : "text-admin-muted-foreground")} />
                        {i}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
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

        <section id="fim" className="mv-navy mx-3 rounded-[32px] bg-navy px-5 py-16 text-center text-white sm:py-20">
          <h2 className={cn(h2, "mx-auto max-w-2xl")}>Quer ver na sua loja?</h2>
          <p className="mx-auto mt-4 max-w-md text-white/80">Para lanchonete, hamburgueria, pizzaria, food truck e restaurante.</p>
          <div className="mt-8 flex flex-col items-center gap-3">
            <BotaoWhatsapp onde="fim" className="w-full sm:w-auto" />
            <Link href="/mesaviva/entrar" className="flex min-h-11 items-center font-bold text-white underline underline-offset-4">Já sou cliente</Link>
          </div>
        </section>
      </main>
      <SiteFooter />
      <BarraWhatsapp />
    </div>
  );
}
