"use client";

// A cena do topo: a lanchonete com a esteira e as comandas dos quatro canais
// entrando pelo passa-pratos. A imagem é parada; só as comandas se mexem, num
// SVG por cima dela. Há um enquadramento para o computador e outro para o celular.
import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/cn";
import { Logo, MARCAS } from "./Vitrine";
import cenaLarga from "../../../public/vitrine/3d/esteira.webp";
import cenaEstreita from "../../../public/vitrine/3d/esteira-celular.webp";

const canais = [
  { marca: "ifood", nome: ["iFood"], item: "2× X-Salada" },
  { marca: "food99", nome: ["99Food"], item: "1× Duplo Cheddar" },
  { marca: "cardapio", nome: ["Cardápio", "digital"], item: "1× Frango Grill" },
  { marca: "whatsapp", nome: ["WhatsApp"], item: "2× Burger Clássico" },
] as const;

const SIMBOLO = "/marca/marca.webp";
const VOLTA = 14; // segundos para atravessar a esteira
// onde cada comanda está quando a cena está parada (um quarto de volta entre elas)
const PARADAS = [0.82, 0.57, 0.32, 0.07];

/** Caminho por cima da esteira, da ponta da frente até a boca do balcão: [fração, x, y, escala]. */
type Caminho = [number, number, number, number][];

const largo = {
  w: 1480,
  h: 941,
  caminho: [
    [0, 165, 772, 1],
    [0.11, 270, 766, 1],
    [0.32, 530, 732, 0.96],
    [0.57, 800, 672, 0.86],
    [0.82, 982, 605, 0.67],
    [0.9, 1008, 572, 0.4],
    [1, 1000, 538, 0.27],
  ] as Caminho,
  cartao: { l: 252, a: 186, texto: 23, item: true },
};

const estreito = {
  w: 940,
  h: 860,
  caminho: [
    [0, 95, 724, 1],
    [0.07, 145, 712, 1],
    [0.32, 330, 650, 0.96],
    [0.57, 490, 582, 0.88],
    [0.82, 608, 508, 0.7],
    [0.9, 620, 474, 0.42],
    [1, 608, 440, 0.28],
  ] as Caminho,
  cartao: { l: 180, a: 138, texto: 27, item: false },
};

function ponto(caminho: Caminho, t: number) {
  const i = Math.max(1, caminho.findIndex((p) => p[0] >= t));
  const [t0, x0, y0, s0] = caminho[i - 1];
  const [t1, x1, y1, s1] = caminho[i];
  const k = (t - t0) / (t1 - t0);
  return `translate(${x0 + (x1 - x0) * k}px, ${y0 + (y1 - y0) * k}px) scale(${s0 + (s1 - s0) * k})`;
}

const quadros = (nome: string, c: Caminho) =>
  `@keyframes ${nome}{${c
    .map(([t, x, y, s]) => `${t * 100}%{transform:translate(${x}px,${y}px) scale(${s})}`)
    .join("")}}@keyframes ${nome}-luz{0%,100%{opacity:0}4%,96%{opacity:1}}@keyframes ${nome}-z{from{z-index:100}to{z-index:1}}`;

function Comandas({ modelo, nome, className }: { modelo: typeof largo; nome: string; className: string }) {
  const { l, a, texto, item } = modelo.cartao;
  return (
    <>
      <style>{quadros(nome, modelo.caminho)}</style>
        {canais.map((c, i) => {
          const topo = -a - 14;
          const tempo = { animationDuration: `${VOLTA}s`, animationDelay: `-${PARADAS[i] * VOLTA}s` };
          return (
            <svg key={c.marca} viewBox={`0 0 ${modelo.w} ${modelo.h}`} aria-hidden className={cn("tf-mov tf-camada pointer-events-none absolute inset-0 size-full", className)} style={{ ...tempo, zIndex: Math.round(100 - 99 * PARADAS[i]), animationName: `${nome}-z` }}>
            <g className="tf-mov tf-comanda" style={{ transform: ponto(modelo.caminho, PARADAS[i]), animationName: `${nome}, ${nome}-luz`, ...tempo }}>
              <ellipse cy={0} rx={l * 0.4} ry={14} className="fill-navy/20" />
              <rect x={-l / 2} y={topo} width={l} height={a} rx={22} className="fill-white stroke-admin-border" strokeWidth={2} />
              <g transform={`translate(-33 ${topo + 16})`}>
                <image href={c.marca === "cardapio" ? SIMBOLO : MARCAS[c.marca].src} width={66} height={66} />
              </g>
              <text textAnchor="middle" y={topo + (item ? 120 : 112)} fontSize={texto} fontWeight={800} className="fill-navy">
                {item || c.nome.length === 1 ? (
                  c.nome.join(" ")
                ) : (
                  c.nome.map((n, j) => (
                    <tspan key={n} x={0} dy={j ? texto * 0.9 : -6}>
                      {n}
                    </tspan>
                  ))
                )}
              </text>
              {item && (
                <text textAnchor="middle" y={topo + 156} fontSize={18} fontWeight={600} className="fill-admin-muted-foreground">
                  {c.item}
                </text>
              )}
            </g>
            </svg>
          );
        })}
    </>
  );
}

export function Esteira({ className }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pausado, setPausado] = useState(false);
  const [naTela, setNaTela] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let visivel = false;
    const atualizar = () => setNaTela(visivel && !document.hidden);
    const obs = new IntersectionObserver(([e]) => {
      visivel = e.isIntersecting;
      atualizar();
    });
    obs.observe(el);
    document.addEventListener("visibilitychange", atualizar);
    return () => {
      obs.disconnect();
      document.removeEventListener("visibilitychange", atualizar);
    };
  }, []);

  return (
    <figure ref={ref} data-andando={naTela && !pausado} className={cn("tf-esteira", className)}>
      {/* tocar na cena pausa ou retoma; pelo teclado, o botão da legenda */}
      <div onClick={() => setPausado((v) => !v)} className="relative isolate aspect-[940/860] cursor-pointer md:aspect-[1480/941]">
        <div aria-hidden className="tf-luz" />
        <picture>
          <source media="(min-width: 768px)" srcSet={cenaLarga.src} />
          <img src={cenaEstreita.src} width={940} height={860} fetchPriority="high" alt="Ilustração de uma lanchonete: uma esteira leva os pedidos até a equipe na cozinha" className="absolute inset-0 size-full" />
        </picture>
        {/* o balcão de novo, só a parte de cima da boca: a comanda passa por baixo ao entrar */}
        <picture className="pointer-events-none">
          <source media="(min-width: 768px)" srcSet={cenaLarga.src} />
          <img
            src={cenaEstreita.src}
            alt=""
            className="absolute inset-0 z-10 size-full [clip-path:polygon(55.9%_45.9%,73.4%_45.9%,73.4%_52.9%,71.1%_52.9%,70.6%_50.8%,69.1%_49.2%,60.1%_49.2%,58.8%_50.8%,58.5%_52.9%,55.9%_52.9%)] md:[clip-path:polygon(59.5%_50.8%,76.4%_50.8%,76.4%_58.2%,73.3%_58.2%,73.1%_56.3%,72%_55.2%,63.2%_55.2%,62.3%_56.3%,62%_58.2%,59.5%_58.2%)]"
          />
        </picture>
        <Comandas modelo={estreito} nome="tf-estreito" className="md:hidden" />
        <Comandas modelo={largo} nome="tf-largo" className="hidden md:block" />
        {/* aviso da cozinha, ao lado do computador da atendente */}
        <span aria-hidden className="tf-mov tf-novo absolute z-[120] top-[37%] left-[70%] rounded-full bg-mostarda px-3 py-1 text-xs font-extrabold text-navy shadow-site md:top-[39%] md:left-[79%] md:text-sm">
          Novo
        </span>
        {pausado && (
          <span role="status" className="absolute bottom-2 left-1/2 z-[130] flex -translate-x-1/2 items-center gap-2 rounded-full bg-navy px-4 py-2 text-sm font-bold whitespace-nowrap text-white shadow-site motion-reduce:hidden">
            <Play aria-hidden className="size-4" /> Pausado. Toque para continuar
          </span>
        )}
      </div>
      <figcaption className="relative flex items-center justify-center">
        <ul aria-label="Pedidos chegam por" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm font-bold">
          {canais.map((c) => (
            <li key={c.marca} className="flex items-center gap-1.5">
              {c.marca === "cardapio" ? (
                // eslint-disable-next-line @next/next/no-img-element -- símbolo da marca, 24px
                <img src={SIMBOLO} alt="" width={24} height={25} />
              ) : (
                <Logo marca={c.marca} escala={0.75} />
              )}
              {c.nome.join(" ")}
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setPausado((v) => !v)} aria-label={pausado ? "Retomar a animação" : "Pausar a animação"} className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:right-0 focus-visible:grid focus-visible:size-11 focus-visible:place-items-center focus-visible:rounded-full focus-visible:bg-admin-card motion-reduce:hidden">
          {pausado ? <Play aria-hidden className="size-4" /> : <Pause aria-hidden className="size-4" />}
        </button>
      </figcaption>
    </figure>
  );
}
