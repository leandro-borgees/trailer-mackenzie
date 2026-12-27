// O topo: a promessa, o botão e a esteira com os pedidos entrando na cozinha.
import { ArrowDown } from "lucide-react";
import { Esteira } from "./Esteira";
import { BotaoWhatsapp } from "./Pecas";

export function Hero() {
  return (
    <section id="topo" className="px-4 pt-[96px] pb-4 sm:px-6 sm:pt-[108px]">
      <div className="mx-auto grid max-w-[1200px] items-center gap-6 lg:grid-cols-[minmax(0,.85fr)_minmax(0,1.15fr)] lg:gap-10">
        <div id="topo" className="min-w-0 scroll-mt-28">
          <p className="mb-3 font-mono text-xs font-bold tracking-[.14em] uppercase">Sexta · 19h42 · chapa cheia</p>
          <h1 className="text-[40px] leading-[1.08] font-extrabold text-balance sm:text-[56px] [@media(max-height:500px)]:text-[40px]">Todo pedido chega à mesma fila.</h1>
          <p className="mt-4 max-w-md text-lg leading-8 text-admin-muted-foreground">iFood, 99Food, seu cardápio digital e WhatsApp. Sua equipe vê o que chegou e o que preparar.</p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5">
            <BotaoWhatsapp onde="topo" className="w-full sm:w-auto" />
            <a href="#atendente" className="flex min-h-11 items-center justify-center gap-2 font-bold whitespace-nowrap underline underline-offset-4">
              Ver como funciona <ArrowDown aria-hidden className="size-4" />
            </a>
          </div>
        </div>
        <Esteira />
      </div>
    </section>
  );
}
