"use client";

// Home do site de venda da TeiFood (/mesaviva).
import Image from "next/image";
import Link from "next/link";
import { Banknote, Coins, CreditCard, Gift, Globe, Mic, Percent, Plus, QrCode, Smartphone, Truck } from "lucide-react";
import { AoAparecer, BarraWhatsapp, BotaoWhatsapp, Carimbos, ConversaDeExemplo, FilaDeExemplo } from "./Pecas";
import { FaqAccordion } from "./Pricing";
import { SiteFooter, SiteHeader } from "./SiteHeader";
import { Celular, Janela, Logo, PainelDoDono } from "./Vitrine";
import { cn } from "@/lib/cn";
import acompanhar from "../../../public/vitrine/acompanhar.webp";
import balcao from "../../../public/vitrine/balcao.webp";
import cardapio from "../../../public/vitrine/cardapio.webp";
import cartao from "../../../public/vitrine/cartao.webp";
import pedido1038 from "../../../public/vitrine/pedido-1038.webp";
import pedidos from "../../../public/vitrine/pedidos.webp";
import produto from "../../../public/vitrine/produto.webp";

const wrap = "mx-auto max-w-[1120px] px-4 sm:px-6";
const secao = "scroll-mt-20 py-16 sm:py-24";
const h2 = "text-[30px] leading-[1.12] font-extrabold tracking-tight text-balance sm:text-[42px]";
const apoio = "mt-4 text-base leading-7 text-admin-muted-foreground sm:text-lg sm:leading-8";

// os quatro momentos do mesmo pedido, na ordem em que acontecem
const caminho = [
  ["Camila escolhe no celular", "Ela abre o seu link ou lê o QR Code, pede 2 Frango Grill e escolhe entrega."],
  ["O pedido entra na fila", "Aparece como #1038, com o que ela pediu, o valor e há quanto tempo chegou."],
  ["A equipe prepara e marca pronto", "Um toque no botão. A comanda pode sair sozinha na impressora."],
  ["Sai para entrega ou retirada", "Na entrega com o seu motoboy, Camila vê no mapa onde o pedido está."],
];

const perguntasDaGestao = [
  { pergunta: "O que ainda falta receber?", resposta: "O pagamento na entrega fica marcado como a receber até alguém confirmar. O fiado fica anotado no nome de quem deve, e o caixa fecha o dia com o que entrou." },
  { pergunta: "Qual pedido já pode sair?", resposta: "Os prontos ficam numa coluna só deles. Na entrega, você manda o link para o motoboy e avisa o cliente.", tela: true },
  { pergunta: "O que está acabando?", resposta: "O estoque avisa o que repor. Na ficha de cada lanche você vê quanto gasta para fazer e por quanto vender." },
  { pergunta: "Quanto vendi hoje?", resposta: "Os relatórios mostram os mais vendidos, os dias fortes e o valor por canal, com o que ficou em taxa quando ela é informada." },
];

const Item = ({ icon: Icone, titulo, texto }: { icon: typeof Gift; titulo: string; texto: string }) => (
  <li className="flex gap-4">
    <Icone aria-hidden className="mt-0.5 size-6 shrink-0 text-destaque" />
    <div>
      <h3 className="text-base font-extrabold">{titulo}</h3>
      <p className="mt-1 text-sm leading-6 text-admin-muted-foreground">{texto}</p>
    </div>
  </li>
);

export function LandingPage({ perguntas }: { perguntas?: [string, string][] }) {
  return (
    <div className="admin-theme min-h-dvh overflow-x-clip bg-admin-card text-admin-foreground">
      <SiteHeader />
      <main>
        <section className="pt-[96px] pb-14 sm:pt-[128px] sm:pb-20">
          <div className={cn(wrap, "grid items-center gap-10 lg:grid-cols-[1fr_1.05fr] lg:gap-12")}>
            <div id="topo">
              <h1 className="text-[36px] leading-[1.08] font-extrabold tracking-tight text-balance sm:text-[52px]">
                Pedidos do iFood, da 99Food e do WhatsApp numa fila só.
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-8 text-admin-muted-foreground">
                Seu cliente faz o pedido sozinho, conversando no WhatsApp ou pelo seu cardápio. Sua equipe vê o que chegou e o que preparar.
              </p>
              <div className="mt-7 flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:gap-6">
                <BotaoWhatsapp onde="topo" />
                <a href="#recursos" className="flex min-h-11 items-center justify-center font-bold underline underline-offset-4">
                  Ver como chegam os pedidos
                </a>
              </div>
            </div>
            <div className="min-w-0">
              <Image src={balcao} alt="Entrega de uma sacola de pedido no balcão" loading="eager" sizes="(min-width: 1024px) 560px, 100vw" className="aspect-[3/2] w-full rounded-3xl object-cover" />
              <AoAparecer className="relative mx-3 -mt-12 sm:mx-auto sm:-mt-20 sm:max-w-[430px] lg:mr-auto lg:-ml-6">
                <FilaDeExemplo />
              </AoAparecer>
            </div>
          </div>
        </section>

        <section id="recursos" className={cn(secao, "border-y border-admin-border bg-coluna")}>
          <div className={wrap}>
            <h2 className={cn(h2, "max-w-2xl")}>Acompanhe um pedido do começo ao fim.</h2>
            <p className={cn(apoio, "max-w-2xl")}>Os pedidos do iFood, da 99Food, do WhatsApp e do seu cardápio chegam sozinhos. A venda do balcão, sua equipe lança em poucos toques.</p>
            <div className="mt-10 grid items-center gap-10 lg:grid-cols-[1.15fr_.85fr]">
              <ol className="grid gap-6">
                {caminho.map(([titulo, texto], i) => (
                  <li key={titulo} className="flex gap-4">
                    <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-navy text-sm font-extrabold text-white">{i + 1}</span>
                    <div>
                      <h3 className="text-lg font-extrabold">{titulo}</h3>
                      <p className="mt-1 leading-7 text-admin-muted-foreground">{texto}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <figure>
                <Image src={pedido1038} alt="Pedido 1038 na tela: Camila Rocha, entrega, 2 Frango Grill, total R$ 62,80, botão Marcar pronto" sizes="(min-width: 640px) 340px, 90vw" className="mx-auto h-auto w-full max-w-[340px] drop-shadow-xl" />
                <figcaption className="mt-3 text-center text-xs text-admin-muted-foreground">Tela do sistema com dados de exemplo.</figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section id="whatsapp" className={secao}>
          <div className={cn(wrap, "grid items-center gap-10 lg:grid-cols-[.8fr_1.2fr]")}>
            <div>
              <p className="flex items-center gap-3">
                <Logo marca="whatsapp" /> <span className="font-extrabold">WhatsApp</span>
              </p>
              <h2 className={cn(h2, "mt-4")}>Seu cliente pede sozinho, conversando.</h2>
              <p className={apoio}>Um atendente automático anota o pedido no WhatsApp e ele cai na mesma fila da sua equipe, sem ninguém parar para responder.</p>
              <div className="mt-7">
                <p className="mb-3 font-bold">Quer isso na sua loja? Fale com a gente.</p>
                <BotaoWhatsapp onde="meio" className="w-full sm:w-auto" />
              </div>
            </div>
            <ConversaDeExemplo />
          </div>
        </section>

        <section id="fidelidade" className={cn(secao, "bg-navy text-white")}>
          <div className={wrap}>
            <h2 className={cn(h2, "max-w-2xl")}>Dê um motivo para o cliente voltar.</h2>
            <div className="mt-10 grid items-start gap-8 lg:grid-cols-2">
              <div className="rounded-3xl bg-white p-6 text-admin-foreground sm:p-8">
                <h3 className="flex items-center gap-3 text-xl font-extrabold"><Gift aria-hidden className="size-6 text-destaque" />Fidelidade</h3>
                <p className="mt-3 leading-7 text-admin-muted-foreground">Você define a recompensa. No exemplo, 5 pedidos em 30 dias valem R$ 25, e o cliente vê no cardápio quanto falta.</p>
                <div className="mt-6"><Carimbos /></div>
                <AoAparecer className="mt-6">
                  <Image src={cartao} alt="Cartão no cardápio do cliente: faltam 2 pedidos para ganhar R$ 25,00" sizes="(min-width: 1024px) 480px, 90vw" className="vt-cartao h-auto w-full rounded-2xl border border-admin-border" />
                </AoAparecer>
              </div>
              <div className="grid gap-8">
                <div className="rounded-3xl border border-white/25 p-6 sm:p-8">
                  <h3 className="flex flex-wrap items-center gap-3 text-xl font-extrabold"><Coins aria-hidden className="size-6" />Cashback</h3>
                  <p className="mt-3 leading-7 text-white/80">Diferente da fidelidade: uma parte de cada compra vira saldo para o cliente gastar na próxima.</p>
                </div>
                <p className="flex gap-4 px-2 leading-7 text-white/80">
                  <Percent aria-hidden className="mt-1 size-6 shrink-0" />
                  Você também cria cupom de desconto e promoção, faz sorteio e monta a arte da divulgação no próprio sistema.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section id="cliente" className={secao}>
          <div className={wrap}>
            <h2 className={cn(h2, "max-w-2xl")}>Fácil para quem está com fome.</h2>
            <p className={cn(apoio, "max-w-2xl")}>Um cardápio com a sua marca, no link ou no QR Code. Não precisa baixar nada.</p>
            <div tabIndex={0} role="group" aria-label="Telas do cliente" className="-mx-4 mt-10 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:justify-items-center sm:overflow-visible sm:px-0">
              <Celular foto={cardapio} alt="Cardápio com busca, categorias e promoções" className="w-[240px] shrink-0 snap-center sm:w-full sm:max-w-[270px]" />
              <Celular foto={produto} alt="Escolha de adicionais de um lanche" className="w-[240px] shrink-0 snap-center sm:w-full sm:max-w-[270px]" />
              <Celular foto={acompanhar} alt="Acompanhamento da entrega no mapa" className="w-[240px] shrink-0 snap-center sm:w-full sm:max-w-[270px]" />
            </div>
            <ul className="mt-10 grid gap-8 md:grid-cols-3">
              <Item icon={QrCode} titulo="Link ou QR Code" texto="Cole no balcão, na sacola e nas redes." />
              <Item icon={Smartphone} titulo="Do jeito dele" texto="Tamanho, adicionais e observação, sem erro de anotação." />
              <Item icon={Truck} titulo="Retirada ou entrega" texto="Taxa calculada pela distância e rastreio no mapa na entrega própria." />
            </ul>
          </div>
        </section>

        <section id="pagamento" className={cn(secao, "border-y border-admin-border bg-coluna")}>
          <div className={wrap}>
            <h2 className={cn(h2, "max-w-2xl")}>Cada um paga do seu jeito.</h2>
            <p className={cn(apoio, "max-w-2xl")}>Você escolhe o que sua loja aceita.</p>
            <div className="mt-10 grid gap-5 lg:grid-cols-2">
              <div className="rounded-3xl bg-admin-card p-6 shadow-site sm:p-8">
                <p className="flex items-center gap-3">
                  <Logo marca="mercadopago" escala={1.4} /> <span className="text-xl font-extrabold">Mercado Pago</span>
                </p>
                <h3 className="mt-5 text-lg font-extrabold">Online, na hora do pedido</h3>
                <p className="mt-2 leading-7 text-admin-muted-foreground">Pix ou cartão pelo celular. O pedido pago já entra no preparo e o dinheiro cai na sua conta.</p>
                <ul className="mt-5 flex flex-wrap items-center gap-3">
                  <li className="flex h-16 items-center rounded-xl border border-admin-border px-4"><Logo marca="pix" escala={1.35} /></li>
                  <li className="flex h-16 items-center gap-2 rounded-xl border border-admin-border px-4 text-sm font-bold"><CreditCard aria-hidden className="size-6" />Cartão de crédito</li>
                </ul>
              </div>
              <div className="rounded-3xl bg-admin-card p-6 shadow-site sm:p-8">
                <p className="flex items-center gap-3">
                  <Banknote aria-hidden className="size-10 text-destaque" /> <span className="text-xl font-extrabold">Na sua maquininha</span>
                </p>
                <h3 className="mt-5 text-lg font-extrabold">Na entrega ou na retirada</h3>
                <p className="mt-2 leading-7 text-admin-muted-foreground">Dinheiro, débito, crédito, vale-refeição e vale-alimentação, conforme o que sua maquininha aceita. Vale não é pago online.</p>
                <ul className="mt-5 flex flex-wrap items-center gap-3">
                  {(["alelo", "pluxee", "ticket"] as const).map((m) => (
                    <li key={m} className="flex h-16 items-center rounded-xl border border-admin-border px-4"><Logo marca={m} /></li>
                  ))}
                  <li className="flex h-16 items-center rounded-xl border border-admin-border px-4"><Logo marca="vr" /></li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section id="controle" className={secao}>
          <div className={wrap}>
            <h2 className={cn(h2, "max-w-2xl")}>No fim do dia, respostas em vez de caderno.</h2>
            <div className="mt-8 border-t border-admin-border">
              {perguntasDaGestao.map((q) => (
                <details key={q.pergunta} className="group border-b border-admin-border">
                  <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 text-lg font-extrabold [&::-webkit-details-marker]:hidden">
                    {q.pergunta}
                    <Plus aria-hidden className="size-5 shrink-0 transition-transform group-open:rotate-45" />
                  </summary>
                  <div className="pb-6">
                    <p className="max-w-2xl leading-7 text-admin-muted-foreground">{q.resposta}</p>
                    {q.tela && <Janela foto={pedidos} alt="Fila de pedidos com as colunas novos, em preparo, prontos e em entrega" className="mt-5 max-w-3xl" />}
                  </div>
                </details>
              ))}
            </div>
            <div className="mt-12"><PainelDoDono /></div>
            <ul className="mt-10 grid gap-6 md:grid-cols-2">
              <li className="flex gap-4 leading-7 text-admin-muted-foreground">
                <Mic aria-hidden className="mt-1 size-6 shrink-0 text-destaque" />
                <span>Pode pedir falando: “acabou o bacon, pausa o X-Bacon”. Mudança de preço só vale depois que você confirma.</span>
              </li>
              <li className="flex flex-wrap items-center gap-3 font-semibold">
                <Globe aria-hidden className="size-6 text-destaque" /> Nota fiscal direto do pedido
              </li>
            </ul>
          </div>
        </section>

        <section id="duvidas" className={cn(secao, "border-t border-admin-border bg-coluna")}>
          <div className={cn(wrap, "grid gap-10 lg:grid-cols-[.7fr_1.3fr]")}>
            <h2 className={h2}>Antes de começar.</h2>
            <FaqAccordion perguntas={perguntas} />
          </div>
        </section>

        <section id="fim" className="mv-navy bg-navy py-16 text-center text-white sm:py-24">
          <div className={wrap}>
            <h2 className={cn(h2, "mx-auto max-w-2xl")}>Vamos ver como fica na sua loja?</h2>
            <p className="mx-auto mt-4 max-w-xl text-white/80 sm:text-lg">Para lanchonete, hamburgueria, pizzaria, food truck e restaurante.</p>
            <div className="mt-8 flex flex-col items-center gap-3">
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
