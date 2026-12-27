// Os recursos: a fila em destaque e três cartões curtos embaixo.
// Loja, pedidos e valores são de exemplo.
import Image from "next/image";
import { BellRing, Check, Store } from "lucide-react";
import type { ReactNode } from "react";
import { Logo } from "./Vitrine";
import { loja, pedido } from "./exemplo";
import { cn } from "@/lib/cn";
import impressora from "../../../public/vitrine/bastidor/impressora.webp";
import qr from "../../../public/vitrine/bastidor/qr-balcao.webp";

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

function Cartao({ id, titulo, itens, children }: { id?: string; titulo: string; itens: string[]; children: ReactNode }) {
  return (
    <article id={id} className="flex min-w-0 scroll-mt-28 flex-col rounded-3xl bg-admin-card p-5 shadow-site">
      <h3 className="text-[22px] leading-7 font-extrabold text-balance">{titulo}</h3>
      <Itens itens={itens} />
      <div className="mt-auto pt-5">{children}</div>
    </article>
  );
}

const fila: { num: string; nome: string; canal: Canal; itens: string; total: string; tempo: string; situacao: "Novo" | "Em preparo" | "Pronto"; obs?: string; acao?: string }[] = [
  { num: pedido.numero, nome: pedido.cliente, canal: "whatsapp", itens: `${pedido.qtd}× ${pedido.item} · entrega`, obs: pedido.obs, total: pedido.total, tempo: "2 min", situacao: "Novo" },
  { num: "#1042", nome: "Carlos E.", canal: "ifood", itens: "1× Smash Duplo + fritas · entrega", total: "R$ 51,80", tempo: "8 min", situacao: "Em preparo", acao: "Marcar pronto" },
  { num: "#1040", nome: "Pedro H.", canal: "food99", itens: "1× Burger Bacon + milkshake · entrega", total: "R$ 48,80", tempo: "18 min", situacao: "Pronto", acao: "Despachar" },
];

const corSituacao = { Novo: "bg-mostarda text-navy", "Em preparo": "bg-palco-2 text-navy", Pronto: "bg-ganho-suave text-ganho" };

function Fila() {
  return (
    <article className="mv-navy grid gap-8 rounded-3xl bg-navy p-4 text-white shadow-site sm:p-8 lg:grid-cols-[minmax(0,.75fr)_minmax(0,1.25fr)] lg:gap-10">
      <div className="min-w-0 px-1">
        <h3 className="text-[30px] leading-[1.15] font-extrabold text-balance sm:text-[38px]">Veja qual pedido preparar agora</h3>
        <p className="mt-3 text-lg leading-7 text-white/80">Tudo o que chega entra numa fila só.</p>
        <Itens escuro itens={["Fila única: iFood, 99Food, cardápio, WhatsApp e balcão", "Alerta sonoro no pedido novo", "Comanda impressa sozinha (80 mm)"]} />
        <Image src={impressora} alt="Impressora térmica soltando uma comanda na bancada da cozinha" sizes="(min-width: 1024px) 420px, 100vw" className="mt-6 hidden aspect-[16/9] w-full rounded-2xl object-cover lg:block" />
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

const bandeiras = ["pix", "cartao", "vr", "pluxee", "ticket", "alelo"] as const;
const barras = [22, 30, 38, 55, 100, 88, 46];

export function Recursos() {
  return (
    <div className="mt-6 grid gap-4">
      <Fila />
      <div className="grid gap-4 lg:grid-cols-3">
        <Cartao titulo="Cardápio com o seu nome" itens={["Link e QR Code da sua loja", "Fotos, adicionais e complementos", "Abre e fecha no seu horário"]}>
          <Image src={qr} alt="Cliente apontando o celular para o QR Code do cardápio no balcão" sizes="(min-width: 1024px) 340px, 100vw" className="aspect-[16/9] w-full rounded-2xl object-cover" />
        </Cartao>
        <Cartao id="pagamento" titulo="Do Pix ao fiado" itens={["Pix ou cartão pelo link", "Vale na sua maquininha, na entrega ou retirada", "Balcão, fiado e cupom fiscal (NFC-e)"]}>
          <ul aria-label="Formas de pagamento" className="grid grid-cols-3 gap-2">
            {bandeiras.map((m) => (
              <li key={m} className="grid h-14 place-items-center overflow-hidden rounded-xl border border-admin-border bg-white">
                {m === "cartao" ? <span className="text-sm font-bold">Cartão</span> : <Logo marca={m} escala={0.9} />}
              </li>
            ))}
          </ul>
        </Cartao>
        <Cartao titulo="A loja na palma da mão" itens={["Ajudante da loja por texto ou voz", "Estoque e ficha técnica", "Relatórios de vendas"]}>
          <Tela titulo="Vendas de hoje" quando={`${loja} · sexta`}>
            <div className="p-4">
              <p className="text-2xl font-extrabold tabular-nums">R$ 2.971,30</p>
              <p className="text-xs">82 pedidos · pico entre 19h e 21h</p>
              <div aria-hidden className="mt-3 flex h-12 items-end gap-1.5">
                {barras.map((h, i) => (
                  <span key={i} className={cn("flex-1 rounded-t", h > 80 ? "bg-mostarda" : "bg-navy/25")} style={{ height: `${h}%` }} />
                ))}
              </div>
            </div>
          </Tela>
        </Cartao>
      </div>
      <p className="text-center text-sm text-admin-muted-foreground">Telas com loja, pedidos e valores de exemplo.</p>
    </div>
  );
}
