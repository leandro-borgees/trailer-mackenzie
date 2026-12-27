// "Tudo que o sistema faz": um cartão por função, cada um com a própria cena.
// As cenas são desenhos com dados de exemplo; só entram em cena, não são lidas.
import Image from "next/image";
import { Check, Mic } from "lucide-react";
import type { ReactNode } from "react";
import { Logo } from "./Vitrine";
import { cn } from "@/lib/cn";
import lanche from "../../../public/vitrine/lanche-exemplo.webp";

/** Comandas saindo de canais diferentes e caindo na mesma pilha. */
function CenaPedidos() {
  const comandas = [
    { marca: "ifood", pos: "-rotate-6 translate-y-3" },
    { marca: "food99", pos: "rotate-2 -translate-y-1" },
    { marca: "whatsapp", pos: "rotate-6 translate-y-4" },
  ] as const;
  return (
    <div className="flex w-full items-stretch justify-center gap-2 self-stretch pt-5 sm:gap-4">
      {comandas.map(({ marca, pos }) => (
        <div key={marca} className={cn("flex w-24 flex-col rounded-t-lg bg-white px-3 pt-3 pb-7 text-navy shadow-lg sm:w-32", pos)}>
          <Logo marca={marca} />
          <span className="mt-3 block h-2 w-full rounded-full bg-navy/75" />
          <span className="mt-2 block h-2 w-3/4 rounded-full bg-navy/20" />
          <span className="mt-2 block h-2 w-1/2 rounded-full bg-navy/20" />
          <span className="mt-auto block border-t-2 border-dashed border-navy/25 pt-3">
            <span className="block h-2 w-2/3 rounded-full bg-mostarda" />
          </span>
        </div>
      ))}
    </div>
  );
}

/** Um item do cardápio, como o cliente vê, e o QR code da loja. */
function CenaCardapio() {
  // os três quadrados de canto e alguns pontos: parece QR sem levar a lugar nenhum
  const pontos = [[9, 1], [11, 2], [9, 4], [12, 5], [2, 9], [5, 10], [8, 8], [10, 10], [13, 9], [15, 12], [9, 13], [12, 15], [15, 15], [1, 11]];
  return (
    <div className="flex items-center justify-center gap-3">
      <div className="w-36 -rotate-3 overflow-hidden rounded-2xl bg-white text-navy shadow-lg">
        <Image src={lanche} alt="" sizes="144px" className="h-24 w-full object-cover" />
        <div className="p-2.5">
          <p className="text-xs font-bold">Burger Clássico</p>
          <p className="mt-1.5 rounded-lg bg-mostarda py-1 text-center text-xs font-extrabold">+ Adicionar</p>
        </div>
      </div>
      <svg viewBox="-2 -2 21 21" className="size-24 rotate-6 rounded-xl bg-white text-navy shadow-lg" fill="currentColor">
        {[[0, 0], [12, 0], [0, 12]].map(([x, y]) => (
          <g key={`${x}-${y}`}>
            <path d={`M${x} ${y}h5v5h-5z M${x + 1} ${y + 1}v3h3v-3z`} fillRule="evenodd" />
            <rect x={x + 2} y={y + 2} width="1" height="1" />
          </g>
        ))}
        {pontos.map(([x, y]) => (
          <rect key={`${x}.${y}`} x={x} y={y} width="1.6" height="1.6" />
        ))}
      </svg>
    </div>
  );
}

/** Motoboy a caminho: a moto, a rota e a casa do cliente. */
function CenaEntrega() {
  return (
    <svg viewBox="0 0 240 130" className="mx-auto h-36 w-full max-w-72">
      <path d="M14 116H226" className="stroke-rota/25" strokeWidth="3" strokeLinecap="round" />
      <path d="M118 108c26 4 22-34 52-30" fill="none" className="stroke-rota" strokeWidth="3" strokeDasharray="2 8" strokeLinecap="round" />
      {/* casa */}
      <path d="M176 70h44v46h-44z" className="fill-white" />
      <path d="M170 74l28-26 28 26z" className="fill-mostarda" />
      <path d="M192 92h14v24h-14z" className="fill-navy" />
      {/* baú */}
      <rect x="24" y="44" width="38" height="36" rx="6" className="fill-mostarda" />
      <path d="M24 56h38" className="stroke-navy/40" strokeWidth="3" />
      {/* carenagem */}
      <path d="M26 92c0-10 10-14 22-14h22l10 16h10l12-34h10l-6 30c10 2 16 8 18 16H26z" className="fill-rota" />
      <path d="M96 60h20" className="stroke-navy" strokeWidth="5" strokeLinecap="round" />
      {/* piloto */}
      <path d="M62 80l6-28c8-6 18-4 22 4l12 8-4 7-16-6-4 15 14 14-6 6-20-18z" className="fill-navy" />
      <circle cx="82" cy="34" r="13" className="fill-mostarda" />
      <path d="M84 30h11v8H84z" className="fill-navy" />
      {/* rodas */}
      {[44, 118].map((x) => (
        <g key={x}>
          <circle cx={x} cy="102" r="14" className="fill-navy" />
          <circle cx={x} cy="102" r="5" className="fill-white" />
        </g>
      ))}
    </svg>
  );
}

/** A maquininha na mão e as formas de pagar. */
function CenaPagamento() {
  return (
    <div className="flex items-center justify-center gap-5">
      <div className="w-24 rotate-6 rounded-2xl bg-navy p-2.5 pb-3 shadow-lg">
        <div className="rounded-lg bg-salvia px-1 py-2.5 text-center text-navy">
          <p className="text-[11px] font-semibold">Aprovado</p>
          <p className="text-sm font-extrabold tabular-nums">R$ 55,80</p>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1.5">
          {Array.from({ length: 12 }, (_, i) => (
            <span key={i} className={cn("h-2.5 rounded-sm", i === 11 ? "bg-mostarda" : "bg-white/30")} />
          ))}
        </div>
      </div>
      <div className="grid -rotate-3 justify-items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-lg">
        <Logo marca="pix" />
        <Logo marca="vr" />
        <Logo marca="alelo" />
      </div>
    </div>
  );
}

/** Pergunta por voz e a resposta em gráfico. */
function CenaGestao() {
  return (
    <div className="mx-auto w-full max-w-60 rounded-2xl bg-white p-3 text-navy shadow-lg">
      <p className="flex items-center gap-2 rounded-full bg-coluna py-1 pr-3 pl-1 text-xs font-semibold">
        <span className="grid size-7 place-items-center rounded-full bg-mostarda">
          <Mic className="size-4" />
        </span>
        “Quanto vendi no sábado?”
      </p>
      <div className="mt-3 flex h-20 items-end gap-1.5">
        {[34, 40, 46, 52, 68, 100, 30].map((h, i) => (
          <span key={i} className={cn("flex-1 rounded-t-md", i === 5 ? "bg-ganho" : "bg-navy/25")} style={{ height: `${h}%` }} />
        ))}
      </div>
      <p className="mt-1.5 flex gap-1.5 text-center text-[11px] text-admin-muted-foreground">
        {["S", "T", "Q", "Q", "S", "S", "D"].map((d, i) => (
          <span key={i} className="flex-1">{d}</span>
        ))}
      </p>
    </div>
  );
}

/** Cartão de carimbos e o presente no fim. */
function CenaVolta() {
  return (
    <div className="flex items-center justify-center gap-3">
      <div className="-rotate-6 rounded-2xl bg-white p-3 shadow-lg">
        <p className="text-xs font-extrabold text-navy">Cartão fidelidade</p>
        <div className="mt-3 grid grid-cols-5 gap-1.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <span key={n} className={cn("grid size-6 place-items-center rounded-full border-2", n <= 3 ? "border-mostarda bg-mostarda text-navy" : "border-dashed border-navy/30")}>
              {n <= 3 && <Check className="size-4" strokeWidth={3} />}
            </span>
          ))}
        </div>
      </div>
      <svg viewBox="0 0 80 84" className="h-[68px] w-16 shrink-0 rotate-6">
        <path d="M10 36h60v42a4 4 0 01-4 4H14a4 4 0 01-4-4z" className="fill-navy" />
        <rect x="4" y="24" width="72" height="16" rx="4" className="fill-navy-2" />
        <path d="M33 24h14v58H33z" className="fill-white" />
        <path d="M40 24C26 24 16 18 18 10s18-6 22 14c4-20 20-22 22-14s-8 14-22 14z" fill="none" className="stroke-white" strokeWidth="6" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

type Recurso = { nome: string; cena: ReactNode; itens: string[]; fundo: string; caixa?: string; lado?: boolean; escuro?: boolean };

// na ordem da grade: 2+1, 1+1+1 e o último na linha inteira
const recursos: Recurso[] = [
  { nome: "Todos os pedidos numa fila", cena: <CenaPedidos />, fundo: "bg-navy-2", caixa: "sm:col-span-2", escuro: true, itens: ["Fila única: iFood, 99Food, cardápio, WhatsApp e balcão", "Alerta sonoro no pedido novo", "Cronômetro de preparo", "Comanda impressa sozinha (80 mm)", "Modo Balcão para tablet", "Pedido por telefone"] },
  { nome: "Cardápio com o seu nome", cena: <CenaCardapio />, fundo: "bg-destaque-suave", itens: ["Link e QR code da sua loja", "Fotos, adicionais e complementos", "Promoções", "Abre e fecha no seu horário", "Avaliações dos clientes"] },
  { nome: "Entrega sem telefonema", cena: <CenaEntrega />, fundo: "bg-rota-suave", itens: ["Rastreio do entregador no mapa", "Taxa calculada pela distância", "Link para o seu motoboy", "Aviso de “saiu para entrega”", "Entregador do iFood quando precisar"] },
  { nome: "Do Pix ao fiado", cena: <CenaPagamento />, fundo: "bg-ganho-suave", itens: ["Pix e cartão online", "Vale e dinheiro na entrega", "Venda de balcão e fiado", "Abertura e fechamento de caixa", "Cupom fiscal (NFC-e)"] },
  { nome: "A loja na palma da mão", cena: <CenaGestao />, fundo: "bg-palco", itens: ["Ajudante da loja por texto ou voz", "Estoque e ficha técnica", "Calculadora de preço", "Relatórios de vendas", "Finanças por canal"] },
  { nome: "Motivo para voltar", cena: <CenaVolta />, fundo: "bg-mostarda", caixa: "sm:col-span-2 lg:col-span-3", lado: true, itens: ["Cartão fidelidade", "Cashback", "Cupons de desconto", "Sorteios", "Posts prontos para redes sociais"] },
];

export function Recursos() {
  return (
    <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {recursos.map(({ nome, cena, itens, fundo, caixa, lado, escuro }) => (
        <article key={nome} className={cn("flex flex-col overflow-hidden rounded-3xl shadow-site", escuro ? "bg-navy text-white" : "bg-admin-card", lado && "md:flex-row", caixa)}>
          <div aria-hidden className={cn("flex shrink-0 items-center justify-center overflow-hidden px-4", fundo, escuro ? "min-h-52 flex-1" : "h-52", lado && "md:h-auto md:min-h-52 md:w-1/2")}>
            {cena}
          </div>
          <div className={cn("p-6 sm:p-7", !escuro && "flex-1", lado && "md:self-center")}>
            <h3 className="text-[22px] leading-7 font-extrabold text-balance">{nome}</h3>
            <ul className={cn("mt-4 grid gap-x-5 gap-y-2.5", (caixa && !lado) && "md:grid-cols-2", lado && "lg:grid-cols-2")}>
              {itens.map((i) => (
                <li key={i} className="flex gap-2.5 text-[15px] leading-6">
                  <Check aria-hidden className={cn("mt-1 size-4 shrink-0", escuro ? "text-mostarda" : "text-admin-muted-foreground")} />
                  {i}
                </li>
              ))}
            </ul>
          </div>
        </article>
      ))}
    </div>
  );
}
