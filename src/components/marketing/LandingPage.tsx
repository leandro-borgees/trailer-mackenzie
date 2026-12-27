"use client";

// Home do site de venda da TeiFood (/mesaviva).
import Image from "next/image";
import Link from "next/link";
import { Coins, CreditCard, Gift, Mic, Plus, SmartphoneNfc } from "lucide-react";
import { Esteira } from "./Esteira";
import { AoAparecer, BarraWhatsapp, BotaoWhatsapp, Carimbos, ConversaDeExemplo } from "./Pecas";
import { FaqAccordion } from "./Pricing";
import { SiteFooter, SiteHeader } from "./SiteHeader";
import { Celular, Janela, Logo } from "./Vitrine";
import { SimboloMesaViva } from "@/components/ui/SimboloMesaViva";
import { cn } from "@/lib/cn";
import acompanhar from "../../../public/vitrine/acompanhar.webp";
import cardapio from "../../../public/vitrine/cardapio.webp";
import cartao from "../../../public/vitrine/cartao.webp";
import pedidos from "../../../public/vitrine/pedidos.webp";

const wrap = "mx-auto max-w-[1120px]";
// cada assunto é um painel arredondado sobre o fundo claro
const painel = "mv-painel mx-3 scroll-mt-24 rounded-[32px] px-5 py-12 sm:px-10 sm:py-16";
const h2 = "text-[30px] leading-[1.08] font-extrabold tracking-tight text-balance sm:text-[40px]";
const apoio = "mt-4 text-base leading-7 text-admin-muted-foreground sm:text-lg sm:leading-8";

const outros = [
  { pergunta: "Acompanhamento da entrega", resposta: "Você manda o link para o seu motoboy, e o cliente vê no mapa onde o pedido está." },
  { pergunta: "Impressão da comanda", resposta: "A comanda pode sair sozinha na impressora térmica de 80 mm, com a observação em destaque." },
  { pergunta: "Fechamento do caixa", resposta: "Venda de balcão em poucos toques, fiado anotado no nome e o dia fechado com o que entrou." },
  { pergunta: "Estoque e relatórios", resposta: "O que repor, o que mais saiu, os dias fortes e quanto veio de cada canal." },
];

export function LandingPage({ perguntas }: { perguntas?: [string, string][] }) {
  return (
    <div className="admin-theme min-h-dvh overflow-x-clip bg-palco text-admin-foreground">
      <SiteHeader />
      <main className="grid grid-cols-1 gap-3 pb-3">
        <section className="px-4 pt-[96px] pb-6 sm:px-6 sm:pt-[112px]">
          <div className="mx-auto grid max-w-[1360px] items-center gap-4 lg:grid-cols-[minmax(0,.75fr)_minmax(0,1.45fr)]">
            <div id="topo" className="scroll-mt-28">
              <h1 className="text-[40px] leading-[1.03] font-extrabold tracking-tight text-balance sm:text-[56px]">
                Todo pedido chega à <span className="text-destaque-solido">mesma fila.</span>
              </h1>
              <p className="mt-5 max-w-md text-lg leading-8 text-admin-muted-foreground">
                iFood, 99Food, seu cardápio digital e WhatsApp. Sua equipe vê o que chegou e o que preparar.
              </p>
              <BotaoWhatsapp onde="topo" className="mt-7 w-full sm:w-auto" />
            </div>
            <Esteira className="min-w-0" />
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

        <section id="atendente" className={cn(painel, "bg-palco-2")}>
          <div className={cn(wrap, "grid items-center gap-8 lg:grid-cols-[.75fr_1.25fr]")}>
            <div>
              <Logo marca="whatsapp" escala={1.4} />
              <h2 className={cn(h2, "mt-4")}>Seu cliente manda. O atendente anota.</h2>
              <p className={apoio}>Por texto, áudio ou foto, no WhatsApp do seu restaurante. Ele confirma o produto, a quantidade e a observação antes de fechar.</p>
              <p className="mt-3 text-sm leading-6 text-admin-muted-foreground">Se não der para saber qual é o item pela foto, ele pergunta.</p>
            </div>
            <ConversaDeExemplo />
          </div>
        </section>

        <section id="ajudante" className={cn(painel, "bg-admin-card")}>
          <div className={cn(wrap, "grid items-center gap-8 lg:grid-cols-[.8fr_1.2fr]")}>
            <div>
              <h2 className={h2}>Um ajudante dentro da sua loja.</h2>
              <p className={apoio}>Com o balcão cheio, você fala o que aconteceu e ele já resolve no sistema, sem caçar menu.</p>
              <p className="mt-3 text-sm leading-6 text-admin-muted-foreground">Preço, produto novo e promoção só mudam depois que você confirma.</p>
            </div>
            <div className="min-w-0">
              <Janela foto={pedidos} alt="Painel da loja com a fila de pedidos" />
              <AoAparecer className="relative mx-3 -mt-14 sm:mr-6 sm:-mt-32 sm:ml-auto sm:max-w-[360px]">
                <div className="rounded-3xl border border-admin-border bg-admin-card p-4 shadow-site">
                  <p className="flex items-center gap-2 text-sm font-extrabold">
                    <span className="grid size-8 place-items-center rounded-lg bg-navy text-white">
                      <SimboloMesaViva className="size-4" />
                    </span>
                    Ajudante TeiFood
                    <Mic aria-hidden className="ml-auto size-5 text-destaque" />
                  </p>
                  <ol aria-label="Exemplo de conversa do dono com o ajudante" className="mt-3 grid gap-2 text-sm leading-6">
                    <li className="vt-fala justify-self-end rounded-2xl rounded-br-md bg-navy px-3 py-2 text-white">Acabou o bacon</li>
                    <li className="vt-fala rounded-2xl rounded-bl-md bg-coluna px-3 py-2" style={{ animationDelay: ".6s" }}>Pausei o X-Bacon. Ele volta ao cardápio quando você mandar.</li>
                    <li className="vt-fala justify-self-end rounded-2xl rounded-br-md bg-navy px-3 py-2 text-white" style={{ animationDelay: "1.2s" }}>Aumenta o X-Salada para R$ 24</li>
                    <li className="vt-fala rounded-2xl rounded-bl-md border border-destaque px-3 py-2" style={{ animationDelay: "1.8s" }}>
                      X-Salada: de R$ 22 para <b>R$ 24</b>. Posso mudar?
                      <span aria-hidden className="mt-2 block w-fit rounded-lg bg-destaque-solido px-3 py-1 text-xs font-extrabold text-white">Confirmar</span>
                    </li>
                  </ol>
                </div>
              </AoAparecer>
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
              <div className="flex justify-center gap-3 rounded-3xl bg-admin-card p-5 shadow-site">
                <Celular foto={cardapio} alt="Cardápio do cliente com promoções e fidelidade" className="h-fit w-1/2 max-w-[180px]" />
                <Celular foto={acompanhar} alt="Acompanhamento da entrega no mapa" className="mt-8 h-fit w-1/2 max-w-[180px]" />
              </div>
            </div>
          </div>
        </section>

        <section id="mais" className={cn(painel, "bg-admin-card")}>
          <div className={cn(wrap, "grid gap-8 lg:grid-cols-[.7fr_1.3fr]")}>
            <h2 className={h2}>E o resto do dia também.</h2>
            <div className="border-t border-admin-border">
              {outros.map((q) => (
                <details key={q.pergunta} className="group border-b border-admin-border">
                  <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 text-lg font-extrabold [&::-webkit-details-marker]:hidden">
                    {q.pergunta}
                    <Plus aria-hidden className="size-5 shrink-0 transition-transform group-open:rotate-45" />
                  </summary>
                  <p className="pb-5 leading-7 text-admin-muted-foreground">{q.resposta}</p>
                </details>
              ))}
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
