// O topo: a promessa, o botão e a esteira com os pedidos entrando na cozinha.
import { ArrowDown } from "lucide-react";
import { Esteira } from "./Esteira";
import { BotaoWhatsapp, Vantagens } from "./Pecas";

export const CHAMADA = "Ver funcionando no WhatsApp";

export function Hero() {
  return (
    <section id="topo" className="px-4 pt-[96px] pb-2 sm:px-6 sm:pt-[108px]">
      <div className="mx-auto grid max-w-[1200px] items-center gap-6 lg:grid-cols-[minmax(0,.85fr)_minmax(0,1.15fr)] lg:gap-10">
        <div className="min-w-0">
          <p className="mb-3 font-mono text-xs font-bold tracking-[.14em] uppercase">Sexta · 19h42 · chapa cheia</p>
          <h1 className="text-[38px] leading-[1.08] font-extrabold text-balance sm:text-[52px] [@media(max-height:500px)]:text-[40px]">Venda em todo canal sem perder pedido.</h1>
          <p className="mt-4 max-w-md text-lg leading-8 text-admin-muted-foreground">iFood, 99Food, cardápio digital e WhatsApp numa fila só, para lanchonete, açaí, pizzaria e restaurante.</p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5">
            <BotaoWhatsapp onde="topo" texto={CHAMADA} className="w-full sm:w-auto" />
            <a href="#antes-depois" className="flex min-h-11 items-center justify-center gap-2 font-bold whitespace-nowrap underline underline-offset-4">
              Ver como funciona <ArrowDown aria-hidden className="size-4" />
            </a>
          </div>
          <Vantagens className="mt-5 max-w-md" />
        </div>
        <Esteira />
      </div>
    </section>
  );
}
