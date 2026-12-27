"use client";

// Home do site de venda da TeiFood (/mesaviva).
import Image from "next/image";
import Link from "next/link";
import { Bike, BookOpen, ChartColumn, Check, ClipboardList, Coins, CreditCard, Gift, SmartphoneNfc, Wallet } from "lucide-react";
import { Esteira } from "./Esteira";
import { AoAparecer, BarraWhatsapp, BotaoWhatsapp, Carimbos, ConversaDeExemplo } from "./Pecas";
import { FaqAccordion } from "./Pricing";
import { SiteFooter, SiteHeader } from "./SiteHeader";
import { Celular, Logo } from "./Vitrine";
import { Rastreio } from "./Rastreio";
import { cn } from "@/lib/cn";
import cardapio from "../../../public/vitrine/cardapio.webp";
import cartao from "../../../public/vitrine/cartao.webp";

const wrap = "mx-auto max-w-[1120px]";
// cada assunto é um painel arredondado sobre o fundo claro
const painel = "mv-painel mx-3 scroll-mt-24 rounded-[32px] px-5 py-12 sm:px-10 sm:py-16";
const h2 = "text-[30px] leading-[1.08] font-extrabold tracking-tight text-balance sm:text-[40px]";
const apoio = "mt-4 text-base leading-7 text-admin-muted-foreground sm:text-lg sm:leading-8";

// o que o sistema faz, no formato de cartões de plano (sem preço)
const recursos = [
  { nome: "Pedidos", Icone: ClipboardList, destaque: true, itens: ["Fila única: iFood, 99Food, cardápio, WhatsApp e balcão", "Alerta sonoro no pedido novo", "Cronômetro de preparo", "Comanda impressa sozinha (80 mm)", "Modo Balcão para tablet", "Pedido por telefone"] },
  { nome: "Cardápio próprio", Icone: BookOpen, itens: ["Link e QR code da sua loja", "Fotos, adicionais e complementos", "Promoções", "Abre e fecha no seu horário", "Avaliações dos clientes"] },
  { nome: "Entrega", Icone: Bike, itens: ["Rastreio do entregador no mapa", "Taxa calculada pela distância", "Link para o seu motoboy", "Aviso de “saiu para entrega”", "Entregador do iFood quando precisar"] },
  { nome: "Pagamento e caixa", Icone: Wallet, itens: ["Pix e cartão online", "Vale e dinheiro na entrega", "Venda de balcão e fiado", "Abertura e fechamento de caixa", "Cupom fiscal (NFC-e)"] },
  { nome: "Gestão", Icone: ChartColumn, itens: ["Ajudante da loja por texto ou voz", "Estoque e ficha técnica", "Calculadora de preço", "Relatórios de vendas", "Finanças por canal"] },
  { nome: "Cliente que volta", Icone: Gift, itens: ["Cartão fidelidade", "Cashback", "Cupons de desconto", "Sorteios", "Posts prontos para redes sociais"] },
];

export function LandingPage({ perguntas }: { perguntas?: [string, string][] }) {
  return (
    <div className="admin-theme tema-cafe min-h-dvh overflow-x-clip bg-palco text-admin-foreground">
      <SiteHeader />
      <main className="grid grid-cols-1 gap-3 pb-3">
        <section className="px-4 pt-[96px] pb-6 sm:px-6 sm:pt-[112px]">
          <div className="mx-auto grid max-w-[1360px] items-center gap-4 lg:grid-cols-[minmax(0,.85fr)_minmax(0,1.35fr)]">
            <div id="topo" className="scroll-mt-28">
              <h1 className="text-[42px] leading-[1.08] font-extrabold text-balance sm:text-[60px]">
                Todo pedido chega à mesma fila.
              </h1>
              <p className="mt-5 max-w-md text-lg leading-8 text-admin-muted-foreground">
                iFood, 99Food, seu cardápio digital e WhatsApp. Sua equipe vê o que chegou e o que preparar.
              </p>
              <BotaoWhatsapp onde="topo" className="mt-7 w-full sm:w-auto" />
            </div>
            <Esteira className="min-w-0" />
          </div>
        </section>

        <section id="atendente" className={cn(painel, "mv-navy bg-navy text-white sm:py-24")}>
          <div className={cn(wrap, "grid items-center gap-10 lg:grid-cols-[.8fr_1.2fr]")}>
            <div>
              <Logo marca="whatsapp" escala={1.8} className="rounded-full bg-white p-1" />
              <h2 className="mt-5 text-[36px] leading-[1.08] font-extrabold tracking-tight text-balance sm:text-[46px]"><span className="block">Seu cliente manda.</span> <span className="block">O atendente anota.</span></h2>
              <p className="mt-5 text-lg leading-8 text-white/85">Um atendente no WhatsApp do seu restaurante. Ele entende texto, áudio e foto, tira o pedido e manda para a sua fila.</p>
              <ul className="mt-6 grid gap-3 font-semibold">
                {["Responde na hora, mesmo no pico", "Confirma item, quantidade e observação", "Na dúvida sobre a foto, ele pergunta"].map((t) => (
                  <li key={t} className="flex items-center gap-3">
                    <Check aria-hidden className="size-5 shrink-0 text-mostarda" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <div className="text-admin-foreground">
              <ConversaDeExemplo />
            </div>
          </div>
        </section>

        <section id="entrega" className={cn(painel, "bg-palco-2")}>
          <div className={cn(wrap, "grid items-center gap-8 lg:grid-cols-[.8fr_1.2fr]")}>
            <div>
              <h2 className={h2}>Seu cliente vê onde o entregador está.</h2>
              <p className={apoio}>Saiu para entrega, ele acompanha no mapa e sabe quantos minutos faltam. Menos gente perguntando “cadê meu pedido?”.</p>
              <ul className="mt-6 grid gap-3 font-semibold">
                {["O seu motoboy só abre um link no celular", "Sem instalar aplicativo", "Taxa de entrega calculada pela distância"].map((t) => (
                  <li key={t} className="flex items-center gap-3">
                    <Check aria-hidden className="size-5 shrink-0" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <Rastreio />
          </div>
        </section>

        <section id="recursos" className={cn(painel, "bg-admin-card")}>
          <div className={wrap}>
            <h2 className={cn(h2, "text-center")}>Tudo que o sistema faz.</h2>
            <p className={cn(apoio, "text-center")}>Um lugar só para vender, preparar, entregar e cuidar da loja.</p>
            <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {recursos.map(({ nome, Icone, itens, destaque }) => (
                <article key={nome} className={cn("rounded-3xl border p-6 sm:p-7", destaque ? "border-navy bg-navy text-white shadow-site" : "border-admin-border")}>
                  <h3 className="flex items-center gap-3 text-xl font-extrabold">
                    <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-mostarda text-navy">
                      <Icone aria-hidden className="size-6" />
                    </span>
                    {nome}
                  </h3>
                  <ul className="mt-5 grid gap-2.5">
                    {itens.map((i) => (
                      <li key={i} className="flex gap-2.5 text-[15px] leading-6">
                        <Check aria-hidden className={cn("mt-1 size-4 shrink-0", destaque ? "text-mostarda" : "text-admin-success")} />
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

        <section id="fidelidade" className={cn(painel, "bg-palco-2")}>
          <div className={wrap}>
            <h2 className={cn(h2, "max-w-2xl")}>Um motivo para pedir de novo.</h2>
            <p className={cn(apoio, "max-w-2xl")}>Você escolhe a regra. O cliente vê no cardápio o que já ganhou e o que falta.</p>
            <div className="mt-8 grid items-stretch gap-3 lg:grid-cols-3">
              <div className="rounded-3xl bg-admin-card p-6 shadow-site">
                <h3 className="flex items-center gap-2 text-lg font-extrabold"><Gift aria-hidden className="size-6 text-destaque" />Fidelidade</h3>
                <p className="mt-2 leading-7 text-admin-muted-foreground">Seu cliente vê quanto falta para ganhar a recompensa.</p>
                <div className="mt-5"><Carimbos /></div>
                <AoAparecer className="mt-5">
                  <Image src={cartao} alt="Cartão no cardápio do cliente: faltam 2 pedidos para ganhar R$ 25,00" sizes="(min-width: 1024px) 320px, 90vw" className="vt-cartao h-auto w-full rounded-2xl border border-admin-border" />
                </AoAparecer>
              </div>
              <div className="rounded-3xl bg-admin-card p-6 shadow-site">
                <h3 className="flex items-center gap-2 text-lg font-extrabold"><Coins aria-hidden className="size-6 text-destaque" />Cashback</h3>
                <p className="mt-2 leading-7 text-admin-muted-foreground">Parte da compra vira saldo para o próximo pedido.</p>
                <div className="mt-5 rounded-2xl bg-navy p-5 text-white">
                  <p className="text-sm text-white/80">Seu saldo (exemplo)</p>
                  <p className="mt-1 text-3xl font-extrabold tabular-nums">R$ 4,30</p>
                  <p className="mt-3 text-sm text-white/80">Use no próximo pedido.</p>
                </div>
              </div>
              <div className="flex justify-center rounded-3xl bg-admin-card p-5 shadow-site">
                <Celular foto={cardapio} alt="Cardápio do cliente com promoções e fidelidade" className="h-fit w-full max-w-[200px]" />
              </div>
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
