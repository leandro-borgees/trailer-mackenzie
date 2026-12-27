"use client";

// A cena do topo: a foto de uma cozinha em serviço e, na bancada, a esteira
// levando os pedidos dos quatro canais. Tocar pausa; a foto não se mexe.
import Image from "next/image";
import { useState } from "react";
import { Pause, Play } from "lucide-react";
import { Logo } from "./Vitrine";
import { pedido } from "./exemplo";
import cozinha from "../../../public/vitrine/bastidor/cozinha.webp";

const SIMBOLO = "/marca/marca.webp";

const comandas = [
  { marca: "whatsapp", canal: "WhatsApp", num: pedido.numero, item: `${pedido.qtd}× ${pedido.item}` },
  { marca: "ifood", canal: "iFood", num: "#1042", item: "1× Smash Duplo" },
  { marca: "food99", canal: "99Food", num: "#1040", item: "1× Milkshake" },
  { marca: "cardapio", canal: "Cardápio", num: "#1039", item: "1× Burger Bacon" },
] as const;

function Fileira({ copia }: { copia?: boolean }) {
  return (
    <ul aria-label={copia ? undefined : "Pedidos chegando"} aria-hidden={copia} className="flex">
      {comandas.map((c) => (
        <li key={c.marca} className="w-[156px] shrink-0 pr-3">
          <div className="rounded-xl bg-white px-3 py-2 text-navy shadow-xl">
            <p className="flex items-center gap-1.5 text-sm font-extrabold">
              {c.marca === "cardapio" ? (
                // eslint-disable-next-line @next/next/no-img-element -- símbolo da marca, 20px
                <img src={SIMBOLO} alt="" width={20} height={21} />
              ) : (
                <span aria-hidden className="flex">
                  <Logo marca={c.marca} escala={0.65} />
                </span>
              )}
              {c.canal}
            </p>
            <p className="mt-1 truncate text-xs font-semibold">{c.item}</p>
            <p className="text-[11px] text-admin-muted-foreground tabular-nums">Pedido {c.num}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Esteira() {
  const [parada, setParada] = useState(false);
  return (
    <figure data-parada={parada} onClick={() => setParada((v) => !v)} className="tf-esteira relative isolate overflow-hidden rounded-3xl bg-navy shadow-site">
      <Image src={cozinha} alt="Cozinha em serviço: um cozinheiro na bancada de inox e a tela de pedidos na parede" priority sizes="(min-width: 1024px) 660px, 100vw" className="aspect-[4/3] w-full object-cover object-[55%_50%]" />
      <div className="absolute inset-x-0 bottom-0">
        <div className="tf-trilho relative z-10 -mb-2 flex w-max">
          <Fileira />
          <Fileira copia />
        </div>
        <div aria-hidden className="tf-correia h-6 border-t-4 border-mostarda" />
      </div>
      <button type="button" aria-label={parada ? "Retomar a animação" : "Pausar a animação"} className="absolute top-3 right-3 grid size-11 place-items-center rounded-full bg-white/90 text-navy shadow-site motion-reduce:hidden">
        {parada ? <Play aria-hidden className="size-4" /> : <Pause aria-hidden className="size-4" />}
      </button>
    </figure>
  );
}
