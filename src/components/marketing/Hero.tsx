// O topo: a chapa trabalhando, a conversa e a comanda do mesmo pedido.
import Image from "next/image";
import { ArrowDown, Store } from "lucide-react";
import { Comanda } from "./Comanda";
import { BotaoWhatsapp } from "./Pecas";
import { Logo } from "./Vitrine";
import { Conversa, Fala } from "./Zap";
import { pedido } from "./exemplo";
import chapa from "../../../public/vitrine/bastidor/chapa.webp";

const SIMBOLO = "/marca/marca.webp";

function Canais() {
  const item = "flex min-h-9 items-center gap-1.5 rounded-full bg-admin-card px-3 shadow-site";
  return (
    <ul aria-label="Pedidos chegam por" className="mt-6 flex flex-wrap gap-2 text-sm font-bold">
      {(["whatsapp", "ifood", "food99"] as const).map((m) => (
        <li key={m} className={item}>
          <Logo marca={m} escala={0.7} />
          <span aria-hidden>{{ whatsapp: "WhatsApp", ifood: "iFood", food99: "99Food" }[m]}</span>
        </li>
      ))}
      <li className={item}>
        {/* eslint-disable-next-line @next/next/no-img-element -- símbolo da marca, 22px */}
        <img src={SIMBOLO} alt="" width={22} height={23} />
        Cardápio digital
      </li>
      <li className={item}>
        <Store aria-hidden className="size-5" /> Balcão
      </li>
    </ul>
  );
}

export function Hero() {
  return (
    <section className="px-4 pt-[96px] pb-6 sm:px-6 sm:pt-[112px]">
      <div className="mx-auto grid max-w-[1200px] items-center gap-8 lg:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)] lg:gap-12">
        <div id="topo" className="min-w-0 scroll-mt-28">
          <p className="mb-3 font-mono text-xs font-bold tracking-[.14em] uppercase">Sexta · 19h42 · chapa cheia</p>
          <h1 className="text-[40px] leading-[1.08] font-extrabold text-balance sm:text-[60px] [@media(max-height:500px)]:text-[40px]">Todo pedido chega à mesma fila.</h1>
          <p className="mt-5 max-w-md text-lg leading-8 text-admin-muted-foreground [@media(max-height:500px)]:mt-3 [@media(max-height:500px)]:leading-7">
            iFood, 99Food, seu cardápio digital e WhatsApp. Sua equipe vê o que chegou e o que preparar.
          </p>
          <div className="mt-7 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5 [@media(max-height:500px)]:mt-4">
            <BotaoWhatsapp onde="topo" className="w-full sm:w-auto" />
            <a href="#atendente" className="flex min-h-11 items-center justify-center gap-2 font-bold whitespace-nowrap underline underline-offset-4">
              Ver como funciona <ArrowDown aria-hidden className="size-4" />
            </a>
          </div>
          <Canais />
        </div>

        {/* no computador a conversa e a comanda ficam por cima da foto; antes disso, uma coisa embaixo da outra */}
        <div className="relative mx-auto grid w-full max-w-xl min-w-0 gap-4 sm:grid-cols-2 sm:items-start lg:block lg:max-w-none lg:pb-72">
          <figure className="relative overflow-hidden rounded-3xl shadow-site sm:col-span-2 lg:ml-20">
            <Image src={chapa} alt="Chapeiro montando lanches na chapa durante o serviço" priority sizes="(min-width: 1024px) 560px, 100vw" className="aspect-[5/4] w-full object-cover" />
          </figure>
          <Conversa rotulo="Exemplo de pedido pelo WhatsApp" dia="HOJE" campo={false} className="mx-auto max-w-[300px] sm:mx-0 lg:absolute lg:bottom-0 lg:left-0 lg:w-[232px] xl:w-[260px]">
            <Fala de="cliente" hora="19:42" className="!text-[13px]">
              boa noite! {pedido.qtd} desse aí, {pedido.obs} pfv
            </Fala>
            <Fala de="loja" hora="19:42" className="!text-[13px]">
              Anotei: <b>{pedido.qtd}× {pedido.item}</b>, {pedido.obs}. Pix ou cartão?
            </Fala>
            <Fala de="cliente" hora="19:44" className="!text-[13px]">
              pix, já paguei
            </Fala>
          </Conversa>
          <Comanda className="mx-auto w-full max-w-[300px] sm:mt-2 lg:absolute lg:right-0 lg:bottom-0 lg:mt-0 lg:w-[212px] lg:rotate-2 xl:w-[240px]" />
        </div>
      </div>
    </section>
  );
}
