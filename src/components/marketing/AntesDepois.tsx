"use client";

// A mesma sexta-feira de dois jeitos: o visitante arrasta a divisória entre a bagunça e a fila única.
// Loja, pedidos e valores são de exemplo.
import Image from "next/image";
import { useState } from "react";
import { BellRing, ChevronsLeftRight, Store } from "lucide-react";
import { Logo } from "./Vitrine";
import { pedido } from "./exemplo";
import { cn } from "@/lib/cn";
import cozinha from "../../../public/vitrine/bastidor/cozinha.webp";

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

const fila: { num: string; nome: string; canal: Canal; itens: string; total: string; situacao: "Novo" | "Em preparo" | "Pronto" }[] = [
  { num: pedido.numero, nome: pedido.cliente, canal: "whatsapp", itens: `${pedido.qtd}× ${pedido.item}`, total: pedido.total, situacao: "Novo" },
  { num: "#1042", nome: "Carlos E.", canal: "ifood", itens: "1× Smash Duplo + fritas", total: "R$ 51,80", situacao: "Em preparo" },
  { num: "#1041", nome: "Bia S.", canal: "cardapio", itens: "2× X-Salada", total: "R$ 44,00", situacao: "Em preparo" },
  { num: "#1040", nome: "Pedro H.", canal: "food99", itens: "1× Burger Bacon + milkshake", total: "R$ 48,80", situacao: "Pronto" },
];

const corSituacao = { Novo: "bg-mostarda text-navy", "Em preparo": "bg-palco-2 text-navy", Pronto: "bg-ganho-suave text-ganho" };

// os avisos que chegam todos juntos; a posição é em % para caber em qualquer largura
const avisos: { canal: Canal; texto: string; lugar: string }[] = [
  { canal: "whatsapp", texto: "“oi, vocês receberam meu pedido??”", lugar: "top-[15%] left-[4%] -rotate-3" },
  { canal: "ifood", texto: "Novo pedido no iFood", lugar: "top-[31%] right-[5%] rotate-2" },
  { canal: "food99", texto: "99Food: aceite em 5 min", lugar: "top-[48%] left-[8%] rotate-1" },
  { canal: "whatsapp", texto: "“moço, cadê meu lanche?”", lugar: "top-[64%] right-[7%] -rotate-2" },
];

export function AntesDepois() {
  const [corte, setCorte] = useState(50);
  return (
    <div className="relative mx-auto h-[400px] w-full max-w-[640px] overflow-hidden rounded-3xl bg-admin-card shadow-site select-none sm:h-[460px]">
      {/* depois: a fila */}
      <div role="group" aria-label="Depois: todos os pedidos numa fila só" className="absolute inset-0 flex flex-col">
        <p className="flex items-center justify-between gap-2 border-b border-admin-border bg-coluna px-4 py-3">
          <b className="flex items-center gap-2">
            <BellRing aria-hidden className="size-4 text-destaque" /> Fila de pedidos
          </b>
          <span className="text-xs text-admin-muted-foreground">sexta · 19:47</span>
        </p>
        <ul className="grid flex-1 content-center gap-2 p-3">
          {fila.map((p) => (
            <li key={p.num} className={cn("rounded-xl border p-3", p.situacao === "Novo" ? "border-mostarda bg-mostarda/10" : "border-admin-border")}>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <b className="tabular-nums">{p.num}</b>
                <span className="font-semibold">{p.nome}</span>
                <Origem canal={p.canal} />
                <span className={cn("ml-auto rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap", corSituacao[p.situacao])}>{p.situacao}</span>
              </p>
              <p className="mt-1 flex justify-between gap-3 text-sm">
                <span className="truncate">{p.itens}</span>
                <b className="whitespace-nowrap tabular-nums">{p.total}</b>
              </p>
            </li>
          ))}
        </ul>
      </div>

      {/* antes: a bagunça, recortada até a divisória */}
      <div role="group" aria-label="Antes: avisos de todos os lados ao mesmo tempo" className="absolute inset-0 bg-grafite" style={{ clipPath: `inset(0 ${100 - corte}% 0 0)` }}>
        <Image src={cozinha} alt="Cozinha cheia na hora do pico" fill sizes="(min-width: 1024px) 640px, 100vw" className="object-cover opacity-60" />
        {avisos.map((a) => (
          <p key={a.texto} className={cn("absolute flex max-w-[70%] items-center gap-2 rounded-2xl bg-white px-3 py-2.5 text-sm font-semibold text-admin-foreground shadow-site", a.lugar)}>
            <span aria-hidden className="flex shrink-0">
              <Logo marca={a.canal as "whatsapp" | "ifood" | "food99"} escala={0.6} />
            </span>
            {a.texto}
          </p>
        ))}
        <p aria-hidden className="absolute bottom-[5%] left-[5%] -rotate-6 rounded-md bg-white px-3 py-2 font-mono text-xs leading-5 text-admin-foreground shadow-site">
          mesa? entrega?
          <br />
          2x bacon s/ cebola??
          <br />
          troco p/ 100
        </p>
      </div>

      <span aria-hidden className="pointer-events-none absolute top-14 left-3 rounded-full bg-grafite px-3 py-1 text-xs font-bold text-white" style={{ opacity: corte > 20 ? 1 : 0 }}>
        Antes
      </span>
      <span aria-hidden className="pointer-events-none absolute right-3 bottom-3 rounded-full bg-mostarda px-3 py-1 text-xs font-bold text-botao-texto" style={{ opacity: corte < 80 ? 1 : 0 }}>
        Com o TeiFood
      </span>

      <input
        type="range"
        min={0}
        max={100}
        value={corte}
        onChange={(e) => setCorte(Number(e.target.value))}
        aria-label="Arraste para comparar o antes e o depois"
        className="peer absolute inset-0 size-full cursor-ew-resize touch-pan-y appearance-none bg-transparent opacity-0"
      />
      <span aria-hidden className="pointer-events-none absolute inset-y-0 -ml-0.5 w-1 bg-mostarda peer-focus-visible:[&>span]:ring-4 peer-focus-visible:[&>span]:ring-navy" style={{ left: `${corte}%` }}>
        <span className="absolute top-1/2 left-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-mostarda text-botao-texto shadow-site">
          <ChevronsLeftRight className="size-5" />
        </span>
      </span>
    </div>
  );
}
