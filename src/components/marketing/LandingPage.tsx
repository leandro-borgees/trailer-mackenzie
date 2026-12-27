"use client";

// Home do site de venda da TeiFood (/mesaviva).
import Image from "next/image";
import Link from "next/link";
import { Banknote, Bike, ChefHat, Coins, CreditCard, Gift, Globe, Mic, Percent, Plus, ReceiptText, Store } from "lucide-react";
import { AoAparecer, BarraWhatsapp, BotaoWhatsapp, Carimbos, ConversaDeExemplo, FilaDeExemplo } from "./Pecas";
import { FaqAccordion } from "./Pricing";
import { SiteFooter, SiteHeader } from "./SiteHeader";
import { Celular, Janela, Logo, PainelDoDono, type MARCAS } from "./Vitrine";
import { cn } from "@/lib/cn";
import acompanhar from "../../../public/vitrine/acompanhar.webp";
import cardapio from "../../../public/vitrine/cardapio.webp";
import cartao from "../../../public/vitrine/cartao.webp";
import pedidos from "../../../public/vitrine/pedidos.webp";
import cena from "../../../public/vitrine/3d/cena.webp";
import cenaBalcao from "../../../public/vitrine/3d/cena-balcao.webp";
import cenaCozinha from "../../../public/vitrine/3d/cena-cozinha.webp";
import cenaEntrega from "../../../public/vitrine/3d/cena-entrega.webp";
import cenaRua from "../../../public/vitrine/3d/cena-rua.webp";

const wrap = "mx-auto max-w-[1120px]";
// cada assunto é um painel arredondado, empilhado sobre o creme
const painel = "mx-3 scroll-mt-24 rounded-[32px] px-5 py-12 sm:px-10 sm:py-16";
const h2 = "text-[30px] leading-[1.08] font-extrabold tracking-tight text-balance sm:text-[40px]";
const apoio = "mt-4 text-base leading-7 text-admin-muted-foreground";
const cartaoBranco = "rounded-3xl bg-admin-card shadow-site";
// some as bordas da ilustração no fundo da página
const fundida = "[mask-image:radial-gradient(ellipse_at_center,black_62%,transparent_78%)]";

// onde cada etiqueta flutua sobre a cena do topo
const etiquetas: { marca: keyof typeof MARCAS | "cardapio"; texto: string; onde: string }[] = [
  { marca: "ifood", texto: "iFood #8454", onde: "top-[10%] left-[4%]" },
  { marca: "food99", texto: "99Food #7312", onde: "top-[4%] right-[8%]" },
  { marca: "whatsapp", texto: "WhatsApp #1043", onde: "bottom-[24%] left-0" },
  { marca: "cardapio", texto: "Cardápio #1038", onde: "right-0 bottom-[10%]" },
];

const canais: { marca: keyof typeof MARCAS | "cardapio"; titulo: string; texto: string }[] = [
  { marca: "ifood", titulo: "iFood", texto: "O pedido chega sozinho, já confirmado, na mesma fila." },
  { marca: "food99", titulo: "99Food", texto: "Entra ao lado dos outros, sem um tablet a mais no balcão." },
  { marca: "whatsapp", titulo: "WhatsApp", texto: "O atendente automático anota e manda para a equipe." },
  { marca: "cardapio", titulo: "Seu cardápio", texto: "Link ou QR Code com a sua marca, sem baixar nada." },
];

const lugares = [
  { foto: cenaCozinha, alt: "Ilustração da chapa com lanches", icone: ChefHat, titulo: "Na cozinha", texto: "A comanda pode sair sozinha na impressora, com o “sem cebola” em destaque." },
  { foto: cenaBalcao, alt: "Ilustração do balcão com sacolas e um cliente no celular", icone: Store, titulo: "No balcão", texto: "Venda lançada em poucos toques, caixa do dia e fiado anotado no nome." },
  { foto: cenaEntrega, alt: "Ilustração de um motoboy saindo para entrega", icone: Bike, titulo: "Na entrega", texto: "Taxa pela distância, link para o seu motoboy e mapa para o cliente." },
];

const pagamentos = [
  { titulo: "Online pelo Mercado Pago", texto: "Pix ou cartão no celular. O pedido pago já entra no preparo e o dinheiro cai na sua conta.", marcas: ["mercadopago", "pix"] as const, destaque: true },
  { titulo: "Na maquininha", texto: "Dinheiro, débito ou crédito, na entrega ou na retirada, marcado como a receber até alguém confirmar.", marcas: [] as const, destaque: false },
  { titulo: "Vale-refeição e alimentação", texto: "Na sua maquininha, conforme o que ela aceita. Vale não é pago online.", marcas: ["alelo", "pluxee", "ticket", "vr"] as const, destaque: false },
];

const perguntasDaGestao = [
  { pergunta: "O que ainda falta receber?", resposta: "O pagamento na entrega fica marcado como a receber até alguém confirmar. O fiado fica anotado no nome de quem deve, e o caixa fecha o dia com o que entrou." },
  { pergunta: "Qual pedido já pode sair?", resposta: "Os prontos ficam numa coluna só deles. Na entrega, você manda o link para o motoboy e avisa o cliente.", tela: true },
  { pergunta: "O que está acabando?", resposta: "O estoque avisa o que repor. Na ficha de cada lanche você vê quanto gasta para fazer e por quanto vender." },
  { pergunta: "Quanto vendi hoje?", resposta: "Os relatórios mostram os mais vendidos, os dias fortes e o valor por canal, com o que ficou em taxa quando ela é informada." },
];

const Marca = ({ marca, grande }: { marca: keyof typeof MARCAS | "cardapio"; grande?: boolean }) =>
  marca === "cardapio" ? (
    <Globe aria-hidden className={cn("text-destaque", grande ? "size-14" : "size-5")} />
  ) : (
    <Logo marca={marca} escala={grande ? 2 : 0.75} />
  );

export function LandingPage({ perguntas }: { perguntas?: [string, string][] }) {
  return (
    <div className="admin-theme min-h-dvh overflow-x-clip bg-palco text-admin-foreground">
      <SiteHeader />
      <main className="grid gap-3 pb-3">
        <section className="px-5 pt-[100px] sm:pt-[120px]">
          <div className={cn(wrap, "grid items-center gap-4 lg:grid-cols-[.85fr_1.15fr]")}>
            <div id="topo">
              <h1 className="text-[40px] leading-[1.02] font-extrabold tracking-tight text-balance sm:text-[60px] lg:text-[64px]">
                Todos os seus pedidos <span className="text-destaque-solido">numa fila só.</span>
              </h1>
              <p className="mt-5 max-w-md text-lg leading-8 text-admin-muted-foreground">
                iFood, 99Food, WhatsApp, balcão e o seu cardápio. O cliente pede do jeito dele e sua equipe vê tudo num lugar.
              </p>
              <div className="mt-7 flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:gap-6">
                <BotaoWhatsapp onde="topo" />
                <a href="#recursos" className="flex min-h-11 items-center justify-center font-bold underline underline-offset-4">
                  Ver como funciona
                </a>
              </div>
            </div>
            <div className="relative min-w-0">
              <Image src={cena} alt="Ilustração de uma lanchonete com cozinha, balcão, cliente no celular e motoboy saindo para entrega" priority sizes="(min-width: 1024px) 660px, 100vw" className={cn("h-auto w-full", fundida)} />
              <AoAparecer>
                <ul aria-label="Pedidos chegando de cada canal (exemplo)">
                  {etiquetas.map((e, i) => (
                    <li key={e.texto} style={{ animationDelay: `${0.4 + i * 0.5}s` }} className={cn("vt-pedido absolute flex items-center gap-2 rounded-full bg-admin-card py-1.5 pr-3 pl-2 text-[11px] font-extrabold whitespace-nowrap tabular-nums shadow-site sm:text-sm", e.onde)}>
                      <Marca marca={e.marca} /> {e.texto}
                    </li>
                  ))}
                </ul>
              </AoAparecer>
            </div>
          </div>
        </section>

        <section id="recursos" className={cn(painel, "bg-admin-card")}>
          <div className={cn(wrap, "grid items-center gap-8 lg:grid-cols-[.9fr_1.1fr_1fr]")}>
            <div>
              <h2 className={h2}>Cada pedido na sua mão.</h2>
              <p className={apoio}>Chegou, preparou, saiu. A equipe vê o que falta fazer e o cliente vê onde está o pedido dele.</p>
            </div>
            <Image src={cenaRua} alt="Ilustração do pedido saindo da loja com o motoboy" sizes="(min-width: 1024px) 400px, 100vw" className="h-auto w-full rounded-3xl" />
            <AoAparecer>
              <FilaDeExemplo />
            </AoAparecer>
          </div>
        </section>

        <section id="canais" className={cn(painel, "bg-palco-2")}>
          <div className={wrap}>
            <h2 className={cn(h2, "max-w-xl")}>Venda em todo canto, atenda num lugar.</h2>
            <ul className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {canais.map((c) => (
                <li key={c.titulo} className={cn(cartaoBranco, "p-3")}>
                  <span className="grid aspect-[4/3] place-items-center rounded-2xl bg-palco">
                    <Marca marca={c.marca} grande />
                  </span>
                  <h3 className="mt-4 px-1 font-extrabold">{c.titulo}</h3>
                  <p className="mt-1 px-1 pb-2 text-sm leading-6 text-admin-muted-foreground">{c.texto}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="operacao" className={cn(painel, "bg-admin-card")}>
          <div className={cn(wrap, "grid gap-8 lg:grid-cols-[.8fr_2.2fr]")}>
            <div>
              <h2 className={h2}>Feito para o corre do dia.</h2>
              <p className={apoio}>Para lanchonete, hamburgueria, pizzaria, food truck e restaurante.</p>
            </div>
            <ul className="grid gap-3 sm:grid-cols-3">
              {lugares.map((l) => (
                <li key={l.titulo} className="rounded-3xl border border-admin-border bg-admin-card p-2 pb-5">
                  <Image src={l.foto} alt={l.alt} sizes="(min-width: 640px) 260px, 90vw" className="aspect-[4/3] w-full rounded-2xl object-cover" />
                  <h3 className="mt-4 flex items-center gap-2 px-3 font-extrabold"><l.icone aria-hidden className="size-5 text-destaque" />{l.titulo}</h3>
                  <p className="mt-2 px-3 text-sm leading-6 text-admin-muted-foreground">{l.texto}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="whatsapp" className={cn(painel, "bg-palco-2")}>
          <div className={cn(wrap, "grid items-center gap-8 lg:grid-cols-[.8fr_1.2fr]")}>
            <div>
              <Logo marca="whatsapp" escala={1.4} />
              <h2 className={cn(h2, "mt-4")}>Seu cliente pede conversando.</h2>
              <p className={apoio}>Um atendente automático anota o pedido no WhatsApp e ele cai na mesma fila, sem ninguém parar para responder.</p>
              <BotaoWhatsapp onde="meio" className="mt-7 w-full sm:w-auto" />
            </div>
            <ConversaDeExemplo />
          </div>
        </section>

        <section id="cliente" className={cn(painel, "bg-admin-card")}>
          <div className={cn(wrap, "grid items-center gap-10 lg:grid-cols-[.8fr_1.1fr_.9fr]")}>
            <div>
              <h2 className={h2}>Fácil para quem está com fome.</h2>
              <p className={apoio}>Ele escolhe o tamanho e os adicionais, paga, e acompanha a entrega no mapa. Tudo no navegador do celular.</p>
            </div>
            <div className="flex justify-center gap-3 rounded-3xl bg-palco p-5">
              <Celular foto={cardapio} alt="Cardápio com busca, categorias e promoções" className="w-1/2 max-w-[220px]" />
              <Celular foto={acompanhar} alt="Acompanhamento da entrega no mapa" className="mt-8 w-1/2 max-w-[220px]" />
            </div>
            <div id="fidelidade" className="scroll-mt-24 rounded-3xl border border-admin-border p-5">
              <h3 className="flex items-center gap-2 text-lg font-extrabold"><Gift aria-hidden className="size-5 text-destaque" />E ele volta</h3>
              <p className="mt-2 text-sm leading-6 text-admin-muted-foreground">Fidelidade com a recompensa que você escolher. No exemplo, 5 pedidos valem R$ 25.</p>
              <div className="mt-4"><Carimbos /></div>
              <AoAparecer className="mt-4">
                <Image src={cartao} alt="Cartão no cardápio do cliente: faltam 2 pedidos para ganhar R$ 25,00" sizes="(min-width: 1024px) 300px, 90vw" className="vt-cartao h-auto w-full rounded-2xl border border-admin-border" />
              </AoAparecer>
              <p className="mt-4 flex gap-3 text-sm leading-6"><Coins aria-hidden className="mt-0.5 size-5 shrink-0 text-destaque" />Cashback: parte da compra vira saldo para a próxima.</p>
              <p className="mt-2 flex gap-3 text-sm leading-6"><Percent aria-hidden className="mt-0.5 size-5 shrink-0 text-destaque" />Cupom, promoção, sorteio e arte para divulgar.</p>
            </div>
          </div>
        </section>

        <section id="pagamento" className={cn(painel, "bg-palco-2")}>
          <div className={wrap}>
            <h2 className={cn(h2, "max-w-xl")}>Cada um paga do seu jeito.</h2>
            <ul className="mt-8 grid gap-3 lg:grid-cols-3">
              {pagamentos.map((g) => (
                <li key={g.titulo} className={cn(cartaoBranco, "flex flex-col p-6", g.destaque && "ring-2 ring-destaque")}>
                  <h3 className="text-lg font-extrabold">{g.titulo}</h3>
                  <p className="mt-2 mb-6 text-sm leading-6 text-admin-muted-foreground">{g.texto}</p>
                  <div className="mt-auto flex min-h-12 flex-wrap items-center gap-4">
                    {g.marcas.length ? (
                      g.marcas.map((m) => <Logo key={m} marca={m} escala={m === "mercadopago" ? 1.2 : 1} />)
                    ) : (
                      <>
                        <Banknote aria-hidden className="size-9 text-destaque" />
                        <CreditCard aria-hidden className="size-9 text-destaque" />
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="controle" className={cn(painel, "bg-admin-card")}>
          <div className={wrap}>
            <h2 className={cn(h2, "max-w-xl")}>No fim do dia, respostas em vez de caderno.</h2>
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
                <ReceiptText aria-hidden className="size-6 text-destaque" /> Nota fiscal direto do pedido
              </li>
            </ul>
          </div>
        </section>

        <section id="duvidas" className={cn(painel, "bg-palco-2")}>
          <div className={cn(wrap, "grid gap-8 lg:grid-cols-[.7fr_1.3fr]")}>
            <h2 className={h2}>Antes de começar.</h2>
            <FaqAccordion perguntas={perguntas} />
          </div>
        </section>

        <section id="fim" className="mv-navy mx-3 overflow-hidden rounded-[32px] bg-navy text-white">
          <div className={cn(wrap, "grid items-center lg:grid-cols-2")}>
            <div className="px-6 pt-12 pb-8 sm:px-10 lg:py-16">
              <h2 className={h2}>Vamos ver como fica na sua loja?</h2>
              <p className="mt-4 max-w-md text-white/80">Chame no WhatsApp e a gente mostra com o seu cardápio.</p>
              <div className="mt-7 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-6">
                <BotaoWhatsapp onde="fim" className="w-full sm:w-auto" />
                <Link href="/mesaviva/entrar" className="flex min-h-11 items-center font-bold text-white underline underline-offset-4">Já sou cliente</Link>
              </div>
            </div>
            <Image src={cenaRua} alt="" sizes="(min-width: 1024px) 560px, 100vw" className="m-3 aspect-[4/3] w-[calc(100%-24px)] rounded-3xl object-cover lg:ml-0" />
          </div>
        </section>
      </main>
      <SiteFooter />
      <BarraWhatsapp />
    </div>
  );
}
