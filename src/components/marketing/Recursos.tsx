// Os recursos, cada um com a sua composição: a fila em destaque e os demais com
// tela do sistema ou foto do trabalho. Loja, pedidos e valores são de exemplo.
import Image, { type StaticImageData } from "next/image";
import { BellRing, Check, Store } from "lucide-react";
import type { ReactNode } from "react";
import { Logo } from "./Vitrine";
import { loja, pedido } from "./exemplo";
import { cn } from "@/lib/cn";
import impressora from "../../../public/vitrine/bastidor/impressora.webp";
import qr from "../../../public/vitrine/bastidor/qr-balcao.webp";
import motoboy from "../../../public/vitrine/bastidor/motoboy.webp";
import smash from "../../../public/vitrine/bastidor/smash.webp";
import fritas from "../../../public/vitrine/bastidor/fritas.webp";
import shake from "../../../public/vitrine/bastidor/milkshake.webp";
import lanche from "../../../public/vitrine/bastidor/lanche-cliente.webp";

const SIMBOLO = "/marca/marca.webp";

type Canal = "whatsapp" | "ifood" | "food99" | "cardapio" | "balcao";
const nomes: Record<Canal, string> = { whatsapp: "WhatsApp", ifood: "iFood", food99: "99Food", cardapio: "Cardápio digital", balcao: "Balcão" };

function Origem({ canal }: { canal: Canal }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs font-bold">
      {canal === "balcao" ? (
        <Store aria-hidden className="size-4" />
      ) : canal === "cardapio" ? (
        // eslint-disable-next-line @next/next/no-img-element -- símbolo da marca, 16px
        <img src={SIMBOLO} alt="" width={16} height={17} />
      ) : (
        <span aria-hidden className="flex">
          <Logo marca={canal} escala={0.53} />
        </span>
      )}
      {nomes[canal]}
    </span>
  );
}

function Itens({ itens, escuro }: { itens: string[]; escuro?: boolean }) {
  return (
    <ul className="mt-5 grid gap-2.5">
      {itens.map((i) => (
        <li key={i} className="flex gap-2.5 leading-6">
          <Check aria-hidden className={cn("mt-1 size-4 shrink-0", escuro ? "text-mostarda" : "text-admin-muted-foreground")} />
          {i}
        </li>
      ))}
    </ul>
  );
}

function Polaroid({ foto, alt, legenda, className }: { foto: StaticImageData; alt: string; legenda: string; className?: string }) {
  return (
    <figure className={cn("rounded-md bg-white p-2 pb-1 text-navy shadow-xl", className)}>
      <Image src={foto} alt={alt} sizes="(min-width: 1024px) 300px, 90vw" className="aspect-[4/3] w-full rounded-sm object-cover" />
      <figcaption className="py-1.5 text-center text-sm font-semibold">{legenda}</figcaption>
    </figure>
  );
}

/** Cabeçalho de um painel de tela. */
function Tela({ titulo, quando, children, className }: { titulo: string; quando: string; children: ReactNode; className?: string }) {
  return (
    <div role="group" aria-label={`Exemplo de tela: ${titulo}`} className={cn("overflow-hidden rounded-2xl border border-admin-border bg-admin-card text-admin-foreground shadow-site", className)}>
      <p className="flex flex-wrap items-center justify-between gap-2 border-b border-admin-border bg-coluna px-4 py-3">
        <b>{titulo}</b>
        <span className="text-xs text-admin-muted-foreground">{quando}</span>
      </p>
      {children}
    </div>
  );
}

function Bloco({ titulo, resumo, itens, children, invertido, link }: { titulo: string; resumo: string; itens: string[]; children: ReactNode; invertido?: boolean; link?: { href: string; texto: string } }) {
  return (
    <article className="grid gap-8 rounded-3xl bg-admin-card p-4 shadow-site sm:p-8 md:grid-cols-2 md:items-center lg:gap-14">
      <div className={cn("min-w-0 px-1", invertido && "md:order-2")}>
        <h3 className="text-[26px] leading-8 font-extrabold text-balance sm:text-[30px] sm:leading-9">{titulo}</h3>
        <p className="mt-3 text-lg leading-7 text-admin-muted-foreground">{resumo}</p>
        <Itens itens={itens} />
        {link && (
          <a href={link.href} className="mt-3 flex min-h-11 items-center font-bold underline underline-offset-4">
            {link.texto}
          </a>
        )}
      </div>
      <div className="min-w-0">{children}</div>
    </article>
  );
}

const fila: { num: string; nome: string; canal: Canal; itens: string; total: string; tempo: string; situacao: "Novo" | "Em preparo" | "Pronto"; obs?: string; acao?: string }[] = [
  { num: pedido.numero, nome: pedido.cliente, canal: "whatsapp", itens: `${pedido.qtd}× ${pedido.item} · entrega`, obs: pedido.obs, total: pedido.total, tempo: "2 min", situacao: "Novo" },
  { num: "#1042", nome: "Carlos E.", canal: "ifood", itens: "1× Smash Duplo + fritas · entrega", total: "R$ 46,80", tempo: "11 min", situacao: "Em preparo", acao: "Marcar pronto" },
  { num: "#1041", nome: "Juliana S.", canal: "balcao", itens: "3× Smash Duplo · retirada", total: "R$ 89,70", tempo: "8 min", situacao: "Em preparo", acao: "Marcar pronto" },
  { num: "#1040", nome: "Pedro H.", canal: "food99", itens: "1× Burger Bacon + milkshake · entrega", total: "R$ 48,80", tempo: "18 min", situacao: "Pronto", acao: "Despachar" },
  { num: "#1039", nome: "Ana P.", canal: "cardapio", itens: "1× Burger Bacon · retirada", total: "R$ 24,90", tempo: "19 min", situacao: "Pronto", acao: "Concluir" },
];

const corSituacao = { Novo: "bg-mostarda text-navy", "Em preparo": "bg-palco-2 text-navy", Pronto: "bg-ganho-suave text-ganho" };

function Fila() {
  return (
    <article className="mv-navy grid gap-8 rounded-3xl bg-navy p-4 text-white shadow-site sm:p-8 lg:grid-cols-[minmax(0,.75fr)_minmax(0,1.25fr)] lg:gap-10">
      <div className="min-w-0 px-1">
        <h3 className="text-[30px] leading-[1.15] font-extrabold text-balance sm:text-[38px]">Veja qual pedido preparar agora</h3>
        <p className="mt-3 text-lg leading-7 text-white/80">Tudo o que chega entra numa fila só.</p>
        <Itens escuro itens={["Fila única: iFood, 99Food, cardápio, WhatsApp e balcão", "Alerta sonoro no pedido novo", "Comanda impressa sozinha (80 mm)"]} />
        <Polaroid foto={impressora} alt="Impressora térmica soltando uma comanda na bancada da cozinha" legenda="a comanda sai sozinha" className="mx-auto mt-8 max-w-[300px] -rotate-2" />
      </div>
      <Tela titulo="Fila de pedidos" quando="sexta · 19:47" className="self-center">
        <p className="flex items-center gap-2 px-4 pt-3 text-sm font-bold">
          <BellRing aria-hidden className="size-4 text-destaque" /> 1 pedido novo
        </p>
        <ul className="grid gap-2 p-3">
          {fila.map((p) => (
            <li key={p.num} className={cn("rounded-xl border p-3", p.situacao === "Novo" ? "border-mostarda bg-mostarda/10" : "border-admin-border")}>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <b className="tabular-nums">{p.num}</b>
                <span className="font-semibold">{p.nome}</span>
                <Origem canal={p.canal} />
                <span className={cn("ml-auto rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap", corSituacao[p.situacao])}>{p.situacao}</span>
              </p>
              <p className="mt-1 text-sm">
                {p.itens}
                {p.obs && <b className="ml-1.5 rounded bg-mostarda/30 px-1">{p.obs}</b>}
              </p>
              <p className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="tabular-nums">
                  <b>{p.total}</b> <span className="text-admin-muted-foreground">· há {p.tempo}</span>
                </span>
                {p.acao && (
                  <span aria-hidden className="rounded-lg border border-navy/30 px-3 py-1 text-xs font-bold whitespace-nowrap">
                    {p.acao}
                  </span>
                )}
              </p>
            </li>
          ))}
        </ul>
      </Tela>
    </article>
  );
}

const produtos = [
  { foto: lanche, nome: "Burger Bacon", desc: "Pão brioche, blend 160 g, queijo e bacon", preco: "R$ 24,90" },
  { foto: smash, nome: "Smash Duplo", desc: "Dois smash de 90 g, queijo prato e picles", preco: "R$ 29,90" },
  { foto: fritas, nome: "Fritas da casa", desc: "Porção de 300 g com maionese verde", preco: "R$ 16,90" },
  { foto: shake, nome: "Milkshake de chocolate", desc: "400 ml com chantilly", preco: "R$ 18,90" },
];

function Cardapio() {
  return (
    <div className="mx-auto grid max-w-[460px] items-end gap-4 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] md:grid-cols-1 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div role="group" aria-label="Exemplo de cardápio digital no celular" className="overflow-hidden rounded-[30px] border-[7px] border-navy bg-white text-navy shadow-xl">
        <div className="flex items-center gap-2.5 border-b border-admin-border p-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- símbolo da marca, 30px */}
          <img src={SIMBOLO} alt="Cardápio digital TeiFood" width={30} height={32} />
          <p className="leading-tight">
            <b className="block">{loja}</b>
            <span className="text-xs font-bold text-ganho">Aberto até 23h</span>
          </p>
        </div>
        <ul>
          {produtos.map((p) => (
            <li key={p.nome} className="flex items-center gap-2.5 border-b border-admin-border p-2.5 last:border-b-0">
              <Image src={p.foto} alt="" sizes="56px" className="size-14 shrink-0 rounded-lg object-cover" />
              <p className="min-w-0 flex-1">
                <b className="block text-[13px] leading-4">{p.nome}</b>
                <span className="block text-[11px] leading-4 text-admin-muted-foreground">{p.desc}</span>
                <b className="block text-[13px] leading-5 tabular-nums">{p.preco}</b>
              </p>
              <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-navy text-base leading-none text-white">+</span>
            </li>
          ))}
        </ul>
      </div>
      <Polaroid foto={qr} alt="Cliente apontando o celular para o QR Code do cardápio no balcão" legenda="o QR Code do balcão" className="mx-auto w-full max-w-[260px] rotate-2" />
    </div>
  );
}

const saidas = [
  { num: pedido.numero, nome: pedido.cliente, onde: "Rua Oscar Freire · entregador: Diego", taxa: pedido.taxa, situacao: "Saiu para entrega" },
  { num: "#1042", nome: "Carlos E.", onde: "Av. Paulista · Entregador do iFood", taxa: "R$ 5,00", situacao: "Aguardando coleta", ifood: true },
  { num: "#1038", nome: "Marina T.", onde: "Alameda Lorena · entregue às 19:58", taxa: "R$ 5,50", situacao: "Entregue" },
];

function Entrega() {
  return (
    <div className="grid gap-4">
      <figure className="relative overflow-hidden rounded-2xl shadow-site">
        <Image src={motoboy} alt="Motoboy com mochila de entrega no trânsito à noite" sizes="(min-width: 768px) 540px, 100vw" className="aspect-[4/3] w-full object-cover object-[50%_60%]" />
        <figcaption className="absolute bottom-2 left-2 rounded-lg bg-navy px-3 py-1.5 text-sm font-semibold text-white">sexta, 20:04, a caminho com o {pedido.numero}</figcaption>
      </figure>
      <Tela titulo="Expedição" quando="sexta · 20:04">
        <ul className="divide-y divide-admin-border">
          {saidas.map((s) => (
            <li key={s.num} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <p className="min-w-0">
                <b className="block">
                  {s.num} · {s.nome}
                </b>
                <span className="flex items-center gap-1.5 text-xs text-admin-muted-foreground">
                  {s.ifood && <Logo marca="ifood" escala={0.5} />}
                  {s.onde}
                </span>
              </p>
              <p className="ml-auto text-right">
                <b className="block text-sm tabular-nums">{s.taxa}</b>
                <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold", s.situacao === "Aguardando coleta" ? "bg-mostarda/30" : "bg-ganho-suave text-ganho")}>{s.situacao}</span>
              </p>
            </li>
          ))}
        </ul>
      </Tela>
    </div>
  );
}

const recebidos = [
  { como: <Logo marca="pix" escala={0.9} />, valor: "R$ 1.284,60" },
  { como: "Cartão", valor: "R$ 862,30" },
  { como: "Vale-refeição", valor: "R$ 431,90" },
  { como: "Dinheiro", valor: "R$ 318,00" },
  { como: "Fiado anotado", valor: "R$ 74,50" },
];

function Caixa() {
  return (
    <Tela titulo="Caixa de hoje" quando="sexta · 23:12">
      <dl className="divide-y divide-admin-border">
        {recebidos.map((r, i) => (
          <div key={i} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2">
            <dt className="min-w-0 font-semibold">{r.como}</dt>
            <dd className="font-bold whitespace-nowrap tabular-nums">{r.valor}</dd>
          </div>
        ))}
        <div className="flex items-center justify-between gap-3 bg-navy px-4 py-4 text-white">
          <dt className="font-bold">Total do dia</dt>
          <dd className="text-xl font-extrabold whitespace-nowrap tabular-nums">R$ 2.971,30</dd>
        </div>
      </dl>
    </Tela>
  );
}

const origemVendas: { canal: Canal; parte: number }[] = [
  { canal: "whatsapp", parte: 46 },
  { canal: "ifood", parte: 27 },
  { canal: "balcao", parte: 18 },
  { canal: "food99", parte: 9 },
];

function Gestao() {
  const barras = [22, 30, 38, 55, 100, 88, 46];
  return (
    <Tela titulo="Gestão" quando={`${loja} · sexta`}>
      <div className="grid gap-px bg-admin-border sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
        <div className="bg-admin-card p-4">
          <p className="text-xs font-bold text-admin-muted-foreground">Vendas de hoje</p>
          <p className="text-2xl font-extrabold tabular-nums">R$ 2.971,30</p>
          <p className="text-xs">82 pedidos · pico entre 19h e 21h</p>
          <div aria-hidden className="mt-3 flex h-16 items-end gap-1.5">
            {barras.map((h, i) => (
              <span key={i} className={cn("flex-1 rounded-t", h > 80 ? "bg-mostarda" : "bg-navy/25")} style={{ height: `${h}%` }} />
            ))}
          </div>
        </div>
        <div className="bg-admin-card p-4">
          <p className="text-xs font-bold text-admin-muted-foreground">De onde veio a venda</p>
          <ul className="mt-2 grid gap-2">
            {origemVendas.map((o) => (
              <li key={o.canal}>
                <p className="flex justify-between gap-2">
                  <Origem canal={o.canal} />
                  <b className="text-xs tabular-nums">{o.parte}%</b>
                </p>
                <span aria-hidden className="mt-1 block h-1.5 rounded-full bg-palco-2">
                  <span className="block h-full rounded-full bg-navy" style={{ width: `${o.parte}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="bg-admin-card p-4">
          <p className="text-xs font-bold text-admin-muted-foreground">Estoque pedindo atenção</p>
          <p className="text-lg font-extrabold">Pão brioche</p>
          <p className="text-xs">restam 18 unidades</p>
          <span aria-hidden className="mt-2 block h-1.5 rounded-full bg-palco-2">
            <span className="block h-full w-[18%] rounded-full bg-mostarda" />
          </span>
        </div>
        <div className="bg-admin-card p-4">
          <p className="text-xs font-bold text-admin-muted-foreground">Custo do Burger Bacon</p>
          <p className="text-lg font-extrabold tabular-nums">R$ 9,84</p>
          <p className="text-xs">preço de venda R$ 24,90</p>
        </div>
      </div>
    </Tela>
  );
}

function Voltar() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
      <div className="rounded-2xl border-2 border-dashed border-mostarda bg-coluna p-4">
        <p className="text-sm font-bold">Cupom</p>
        <p className="mt-1 text-xl leading-7 font-extrabold text-balance">Volta que tem R$ 10 para você</p>
        <p className="mt-3 w-fit rounded-lg bg-navy px-3 py-1 font-mono text-sm font-bold text-white">VOLTA10</p>
      </div>
      <figure className="overflow-hidden rounded-2xl border border-admin-border sm:row-span-2 md:row-span-1 lg:row-span-2">
        <Image src={smash} alt="Lanche com fritas servido na mesa da lanchonete" sizes="(min-width: 1024px) 260px, 90vw" className="aspect-[4/3] w-full object-cover lg:aspect-square" />
        <figcaption className="p-3 text-sm leading-6">
          <b className="block">Post pronto de sexta</b>
          Sextou com smash duplo e fritas. Pede no WhatsApp.
        </figcaption>
      </figure>
      <div className="rounded-2xl bg-ganho-suave p-4 text-ganho">
        <p className="text-sm font-bold">Sorteio do mês</p>
        <p className="mt-1 leading-6">Quem pedir 4 vezes concorre a um combo para dois.</p>
      </div>
    </div>
  );
}

export function Recursos() {
  return (
    <div className="mt-8 grid gap-4">
      <Fila />
      <Bloco titulo="Cardápio com o seu nome" resumo="Seu cliente abre pelo link ou pelo QR Code." itens={["Link e QR Code da sua loja", "Fotos, adicionais e complementos", "Abre e fecha no seu horário"]}>
        <Cardapio />
      </Bloco>
      <Bloco invertido titulo="Entrega sem telefonema" resumo="A saída de cada pedido fica organizada." itens={["Taxa calculada pela distância", "Link para o seu motoboy", "Entregador do iFood quando precisar"]}>
        <Entrega />
      </Bloco>
      <Bloco titulo="Do Pix ao fiado" resumo="A loja recebe e controla o caixa." itens={["Pix e cartão pelo link", "Venda de balcão e fiado", "Cupom fiscal (NFC-e)"]}>
        <Caixa />
      </Bloco>
      <Bloco invertido titulo="A loja na palma da mão" resumo="Estoque, custos e fechamento no mesmo lugar." itens={["Ajudante da loja por texto ou voz", "Estoque e ficha técnica", "Relatórios de vendas"]}>
        <Gestao />
      </Bloco>
      <Bloco titulo="Motivo para voltar" resumo="Quem comprou tem por que comprar de novo." itens={["Cartão fidelidade e cashback", "Cupons de desconto", "Sorteios e posts prontos"]} link={{ href: "#fidelidade", texto: "Ver fidelidade e cashback" }}>
        <Voltar />
      </Bloco>
      <p className="text-center text-sm text-admin-muted-foreground">Telas com loja, pedidos e valores de exemplo.</p>
    </div>
  );
}
