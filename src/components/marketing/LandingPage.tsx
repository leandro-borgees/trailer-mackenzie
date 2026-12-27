"use client";

// Home do site de venda da TeiFood (/mesaviva): vende a vantagem para o dono da loja e para o cliente
// dele, com as telas de verdade e linguagem simples. O que ainda não funciona leva o selo "em breve".
import Link from "next/link";
import {
  ArrowRight, Banknote, Bike, Boxes, Calculator, ClipboardList, Coins, CreditCard, Gift, Globe, Link2, MapPin,
  Mic, Percent, Printer, ReceiptText, Smartphone, Star, Store, Ticket as Cupom, Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { cn } from "@/lib/cn";
import { FaqAccordion } from "./Pricing";
import { SiteFooter, SiteHeader } from "./SiteHeader";
import { Celular, Janela, Logo, PainelDoDono, type MARCAS } from "./Vitrine";
import acompanhar from "../../../public/vitrine/acompanhar.webp";
import cardapio from "../../../public/vitrine/cardapio.webp";
import cartao from "../../../public/vitrine/cartao.webp";
import Image from "next/image";
import pedidos from "../../../public/vitrine/pedidos.webp";
import produto from "../../../public/vitrine/produto.webp";

// número do atendimento (com DDI), definido no ambiente; vazio esconde os botões
const whatsapp = (process.env.NEXT_PUBLIC_CONTATO_WHATSAPP ?? "").replace(/\D/g, "");

function BotaoWhatsapp() {
  if (!whatsapp) return null;
  return (
    <Button asChild variant="aceitar" className="h-12 rounded-[7px] px-6 font-bold">
      <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer" className="no-underline">
        <Logo marca="whatsapp" className="!size-6 rounded-full bg-white p-0.5" /> Falar no WhatsApp
      </a>
    </Button>
  );
}

const wrap = "mx-auto max-w-[1120px] px-4 sm:px-6";

function Titulo({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <h2 className="text-[30px] leading-[1.12] font-extrabold tracking-tight text-balance sm:text-[42px]">{titulo}</h2>
      <p className="mt-4 text-base leading-7 text-admin-muted-foreground sm:text-lg">{texto}</p>
    </div>
  );
}

function EmBreve() {
  return <span className="rounded-full bg-admin-warning-soft px-2.5 py-0.5 text-xs font-bold text-admin-warning-foreground">em breve</span>;
}

type Item = { icon?: typeof Gift; marca?: keyof typeof MARCAS; titulo: string; texto: string; breve?: boolean };

/** Lista com ícone ou logo da marca. */
function Lista({ itens, className }: { itens: Item[]; className?: string }) {
  return (
    <ul className={cn("grid gap-x-8 gap-y-7", className)}>
      {itens.map((i) => (
        <li key={i.titulo} className="flex gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl border border-admin-border bg-white">
            {i.marca ? <Logo marca={i.marca} className="!size-8" /> : i.icon ? <i.icon className="size-5 text-destaque" aria-hidden /> : null}
          </span>
          <div className="min-w-0">
            <h3 className="flex flex-wrap items-center gap-2 text-base font-extrabold">
              {i.titulo}
              {i.breve && <EmBreve />}
            </h3>
            <p className="mt-1 text-sm leading-6 text-admin-muted-foreground">{i.texto}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

const marcas: { marca: keyof typeof MARCAS; nome?: string; breve?: boolean }[] = [
  { marca: "ifood", nome: "iFood" },
  { marca: "mercadopago", nome: "Mercado Pago" },
  { marca: "pix" },
  { marca: "alelo" },
  { marca: "pluxee" },
  { marca: "ticket" },
  { marca: "vr", nome: "VR", breve: true },
  { marca: "food99", nome: "99Food", breve: true },
  { marca: "whatsapp", nome: "WhatsApp", breve: true },
];

const canais: Item[] = [
  { marca: "ifood", titulo: "iFood", texto: "O pedido cai sozinho na sua tela. Você avisa que está pronto sem trocar de aparelho." },
  { icon: Globe, titulo: "Seu próprio cardápio", texto: "Um link e um QR Code com a sua marca, para o cliente pedir direto de você." },
  { icon: Store, titulo: "Balcão", texto: "Lance a venda na hora, com dinheiro, cartão ou fiado." },
  { marca: "food99", titulo: "99Food", texto: "Os pedidos da 99 na mesma tela dos outros.", breve: true },
];

const doCliente: Item[] = [
  { icon: Smartphone, titulo: "Não precisa baixar nada", texto: "Abre o link, escolhe e pede." },
  { icon: ClipboardList, titulo: "Monta do jeito dele", texto: "Tamanho, adicionais e observação." },
  { icon: MapPin, titulo: "Acompanha a entrega", texto: "Vê no mapa o motoboy chegando." },
  { icon: Star, titulo: "Avalia e pede de novo", texto: "As notas aparecem no seu cardápio." },
];

const voltar: Item[] = [
  { icon: Gift, titulo: "Fidelidade automática", texto: "Você escolhe a regra. Exemplo: 5 pedidos, R$ 25 de presente." },
  { icon: Cupom, titulo: "Cupom de desconto", texto: "Crie um código e divulgue onde quiser." },
  { icon: Percent, titulo: "Promoção sem prejuízo", texto: "Veja quanto precisa vender a mais antes de baixar o preço." },
  { icon: Star, titulo: "Sorteios e posts", texto: "Faça o sorteio e a arte da divulgação no próprio sistema." },
  { icon: Coins, titulo: "Cashback", texto: "Parte do valor volta para o cliente usar na próxima compra.", breve: true },
];

const controle: Item[] = [
  { icon: Wallet, titulo: "Caixa e fiado", texto: "Abra, venda, feche o dia e saiba quem está devendo." },
  { icon: Boxes, titulo: "Estoque", texto: "Mostra o que está acabando antes da correria." },
  { icon: Calculator, titulo: "Custo de cada lanche", texto: "Quanto você gasta para fazer e por quanto vender." },
  { icon: Bike, titulo: "Entregas", texto: "Taxa pela distância, link para o motoboy ou entregador do iFood." },
  { icon: Printer, titulo: "Comanda impressa", texto: "Sai sozinha na impressora da cozinha." },
  { icon: ReceiptText, titulo: "Nota fiscal", texto: "O cupom fiscal direto do pedido.", breve: true },
];

const futuro: Item[] = [
  { marca: "food99", titulo: "99Food", texto: "Mais um canal na mesma fila.", breve: true },
  { marca: "whatsapp", titulo: "Pedido pelo WhatsApp", texto: "O cliente pede conversando.", breve: true },
  { icon: Coins, titulo: "Cashback", texto: "Dinheiro de volta para o cliente.", breve: true },
  { icon: ReceiptText, titulo: "Nota fiscal", texto: "Cupom fiscal no pedido.", breve: true },
];

const secao = "scroll-mt-16 py-20 sm:py-28";

export function LandingPage({ perguntas }: { perguntas?: [string, string][] }) {
  return (
    <div className="admin-theme min-h-dvh overflow-x-clip bg-admin-background text-admin-foreground">
      <SiteHeader />
      <main>
        <section className="bg-navy pt-[120px] text-white sm:pt-[144px]">
          <div className={cn(wrap, "text-center")}>
            <h1 className="mx-auto max-w-4xl text-[38px] leading-[1.05] font-extrabold tracking-tight text-balance sm:text-[64px]">
              Venda mais e controle tudo numa tela só.
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-white/80 sm:text-xl sm:leading-8">
              Pedidos do iFood, do seu cardápio e do balcão juntos. Pagamento, entrega, fidelidade e caixa no mesmo lugar.
            </p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <BotaoWhatsapp />
              <Button asChild variant="aceitar" className="h-12 rounded-[7px] px-7 font-bold">
                <a href="#recursos" className="no-underline">
                  Ver como funciona <ArrowRight />
                </a>
              </Button>
              <Button asChild variant="ghost" className="h-12 rounded-[7px] border border-white/40 px-7 font-bold text-white hover:bg-white/10 hover:text-white">
                <Link href="/mesaviva/entrar" className="no-underline">Já sou cliente</Link>
              </Button>
            </div>
            {/* o painel do dono e o celular do cliente, juntos */}
            <div className="relative mx-auto mt-14 max-w-4xl translate-y-10 text-left text-admin-foreground sm:translate-y-16">
              <Janela priority foto={pedidos} alt="Tela de pedidos com as colunas novos, em preparo, prontos e em entrega" />
              <Celular priority foto={cardapio} alt="Cardápio no celular do cliente, com promoção e fidelidade" className="absolute -right-2 -bottom-8 w-[128px] sm:right-0 sm:w-[190px] lg:-right-8 lg:w-[210px]" />
            </div>
          </div>
        </section>

        <section aria-label="Funciona com" className="border-b border-admin-border bg-white pt-24 pb-10 sm:pt-32">
          <ul className={cn(wrap, "flex flex-wrap items-center justify-center gap-x-10 gap-y-6")}>
            {marcas.map((m) => (
              <li key={m.marca} className="flex items-center gap-2">
                <Logo marca={m.marca} />
                {m.nome && <span className="text-sm font-bold">{m.nome}</span>}
                {m.breve && <EmBreve />}
              </li>
            ))}
          </ul>
        </section>

        <section id="recursos" className={secao}>
          <div className={wrap}>
            <Titulo titulo="Chega de pular de aparelho em aparelho." texto="Todo pedido aparece na mesma fila, com o nome do cliente, o que ele pediu e há quanto tempo está esperando." />
            <Lista itens={canais} className="mt-14 sm:grid-cols-2 lg:grid-cols-4" />
            <p className="mt-10 text-center text-xs text-admin-muted-foreground">As telas desta página são do sistema, com dados de exemplo.</p>
          </div>
        </section>

        <section id="cliente" className={cn(secao, "border-y border-admin-border bg-coluna")}>
          <div className={wrap}>
            <Titulo titulo="Seu cliente pede em poucos toques." texto="Um cardápio bonito, com a sua cara, que funciona em qualquer celular." />
            <div className="-mx-4 mt-12 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:justify-items-center sm:overflow-visible sm:px-0">
              <Celular foto={cardapio} alt="Cardápio com busca, categorias e promoções" className="w-[240px] shrink-0 snap-center sm:w-full sm:max-w-[270px]" />
              <Celular foto={produto} alt="Escolha de adicionais de um lanche" className="w-[240px] shrink-0 snap-center sm:w-full sm:max-w-[270px]" />
              <Celular foto={acompanhar} alt="Acompanhamento da entrega no mapa" className="w-[240px] shrink-0 snap-center sm:w-full sm:max-w-[270px]" />
            </div>
            <Lista itens={doCliente} className="mt-12 sm:grid-cols-2 lg:grid-cols-4" />
          </div>
        </section>

        <section id="pagamento" className={secao}>
          <div className={wrap}>
            <Titulo titulo="Receba do jeito que o cliente quiser pagar." texto="Na hora do pedido, na entrega ou na retirada. Você escolhe o que aceita." />
            <div className="mt-12 grid gap-5 lg:grid-cols-2">
              <div className="rounded-3xl bg-navy p-7 text-white sm:p-10">
                <div className="flex items-center gap-4">
                  <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-white">
                    <Logo marca="mercadopago" />
                  </span>
                  <div>
                    <h3 className="text-2xl font-extrabold">Pelo celular</h3>
                    <p className="text-sm text-white/75">Com o Mercado Pago</p>
                  </div>
                </div>
                <p className="mt-6 leading-7 text-white/85">Conecte sua conta em um clique. O cliente paga antes, o pedido entra sozinho no preparo e o dinheiro cai direto para você.</p>
                <ul className="mt-6 flex flex-wrap items-center gap-3">
                  <li className="flex h-14 items-center rounded-xl bg-white px-4"><Logo marca="pix" /></li>
                  <li className="flex h-14 items-center gap-2 rounded-xl bg-white px-4 text-sm font-bold text-navy"><CreditCard className="size-5" aria-hidden />Cartão de crédito</li>
                </ul>
              </div>
              <div className="rounded-3xl border border-admin-border bg-admin-card p-7 shadow-site sm:p-10">
                <div className="flex items-center gap-4">
                  <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-coluna">
                    <Banknote className="size-8 text-destaque" aria-hidden />
                  </span>
                  <div>
                    <h3 className="text-2xl font-extrabold">Na entrega ou na retirada</h3>
                    <p className="text-sm text-admin-muted-foreground">Dinheiro, cartão e vale</p>
                  </div>
                </div>
                <p className="mt-6 leading-7 text-admin-muted-foreground">Aceite vale-refeição e vale-alimentação na sua maquininha. O sistema marca o que falta receber.</p>
                <ul className="mt-6 flex flex-wrap items-center gap-3">
                  {(["alelo", "pluxee", "ticket"] as const).map((m) => (
                    <li key={m} className="flex h-14 items-center rounded-xl border border-admin-border bg-white px-4"><Logo marca={m} /></li>
                  ))}
                  <li className="flex h-14 items-center gap-2 rounded-xl border border-admin-border bg-white px-4"><Logo marca="vr" /><EmBreve /></li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section id="fidelidade" className={cn(secao, "border-y border-admin-border bg-white")}>
          <div className={wrap}>
            <Titulo titulo="Faça o cliente voltar." texto="Vender uma vez é bom. Ter cliente que pede toda semana é o que paga as contas." />
            <div className="mt-12 grid items-start gap-12 lg:grid-cols-2">
              <Lista itens={voltar} />
              <figure className="self-center rounded-3xl bg-coluna p-5 sm:p-10">
                <Image src={cartao} alt="No cardápio do cliente: faltam 2 pedidos para ganhar R$ 25,00" sizes="(min-width: 1024px) 460px, 90vw" className="h-auto w-full rounded-2xl shadow-site" />
                <figcaption className="mt-5 text-center text-sm font-semibold text-admin-muted-foreground">Seu cliente vê no cardápio quanto falta para ganhar. E volta.</figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section id="controle" className={secao}>
          <div className={wrap}>
            <Titulo titulo="Saiba quanto sobra no fim do dia." texto="Sem caderno e sem planilha. Os números aparecem prontos." />
            <div className="mt-10">
              <PainelDoDono />
            </div>
            <Lista itens={controle} className="mt-16 sm:grid-cols-2 lg:grid-cols-3" />
          </div>
        </section>

        <section className="bg-navy py-16 text-white sm:py-20">
          <div className={cn(wrap, "grid items-center gap-8 md:grid-cols-[1.4fr_1fr]")}>
            <div>
              <h2 className="text-[28px] leading-tight font-extrabold tracking-tight sm:text-[36px]">E quando apertar, é só pedir.</h2>
              <p className="mt-3 max-w-xl leading-7 text-white/80">Um ajudante dentro do sistema: fale ou escreva o que precisa e ele faz. Mudança de preço só vale depois que você confirma.</p>
            </div>
            <p className="flex items-center gap-4 justify-self-start rounded-2xl bg-white/10 px-5 py-4 font-bold md:justify-self-end">
              <Mic className="size-6 shrink-0" aria-hidden />“Acabou o bacon, pausa o X-Bacon.”
            </p>
          </div>
        </section>

        <section className="border-b border-admin-border bg-coluna py-16 sm:py-20">
          <div className={wrap}>
            <Titulo titulo="Vem mais por aí." texto="O que já estamos preparando para as próximas versões." />
            <Lista itens={futuro} className="mt-10 sm:grid-cols-2 lg:grid-cols-4" />
          </div>
        </section>

        <section id="duvidas" className="scroll-mt-20 py-16 sm:py-24">
          <div className={cn(wrap, "grid gap-10 lg:grid-cols-[.7fr_1.3fr]")}>
            <h2 className="text-[30px] leading-tight font-extrabold tracking-tight sm:text-[38px]">Antes de começar.</h2>
            <FaqAccordion perguntas={perguntas} />
          </div>
        </section>

        <section className="px-4 pb-12 sm:px-6 sm:pb-16">
          <div className="mv-navy relative mx-auto max-w-[1072px] overflow-hidden rounded-3xl bg-navy px-6 py-14 text-center text-white sm:px-12 sm:py-20">
            <Link2 aria-hidden className="absolute -top-8 -right-6 size-40 opacity-10" />
            <h2 className="relative mx-auto max-w-3xl text-[30px] leading-tight font-extrabold tracking-tight text-balance sm:text-[44px]">Sua loja organizada e vendendo mais.</h2>
            <p className="relative mx-auto mt-4 max-w-xl text-base text-white/80 sm:text-lg">Para lanchonete, hamburgueria, pizzaria, food truck e restaurante.</p>
            <div className="relative mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <BotaoWhatsapp />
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
