"use client";

// Peças visuais do site de venda: logos das marcas e fotos das telas de verdade
// (public/vitrine, tiradas do servidor de demonstração, com dados inventados).
import { useState } from "react";
import Image, { type StaticImageData } from "next/image";
import { cn } from "@/lib/cn";
import financas from "../../../public/vitrine/financas.webp";
import relatorios from "../../../public/vitrine/relatorios.webp";

/** Só arquivo obtido da própria marca ou autorizado pelo dono (ver public/pagamentos/ORIGEM.txt). */
export const MARCAS = {
  ifood: { nome: "iFood", src: "/canais/ifood.svg", w: 34, h: 34 },
  food99: { nome: "99Food", src: "/canais/99food.svg", w: 30, h: 30 },
  whatsapp: { nome: "WhatsApp", src: "/canais/whatsapp.svg", w: 30, h: 30 },
  mercadopago: { nome: "Mercado Pago", src: "/pagamentos/mercadopago.svg", w: 40, h: 40 },
  pix: { nome: "Pix", src: "/pagamentos/pix.svg", w: 78, h: 28 },
  alelo: { nome: "Alelo", src: "/pagamentos/alelo.svg", w: 70, h: 26 },
  pluxee: { nome: "Pluxee", src: "/pagamentos/pluxee.svg", w: 80, h: 28 },
  vr: { nome: "VR", src: "/pagamentos/vr.png", w: 30, h: 30 },
  ticket: { nome: "Ticket", src: "/pagamentos/ticket.png", w: 70, h: 30 },
} as const;

export function Logo({ marca, className, escala = 1 }: { marca: keyof typeof MARCAS; className?: string; escala?: number }) {
  const m = MARCAS[marca];
  // eslint-disable-next-line @next/next/no-img-element -- logos pequenos em SVG, sem otimização a fazer
  return <img src={m.src} alt={m.nome} width={m.w} height={m.h} className={cn("shrink-0 object-contain", className)} style={{ width: m.w * escala, height: m.h * escala }} />;
}

/** Foto de uma tela do painel numa janela de navegador. No celular corta pela esquerda para continuar legível. */
export function Janela({ foto, alt, className, priority }: { foto: StaticImageData; alt: string; className?: string; priority?: boolean }) {
  return (
    <div className={cn("overflow-hidden rounded-2xl border border-admin-border bg-admin-card shadow-site", className)}>
      <div aria-hidden className="flex h-9 items-center gap-1.5 border-b border-admin-border bg-coluna px-4">
        <span className="size-2.5 rounded-full bg-admin-border" />
        <span className="size-2.5 rounded-full bg-admin-border" />
        <span className="size-2.5 rounded-full bg-admin-border" />
      </div>
      <div className="aspect-[4/4.4] sm:aspect-auto">
        <Image src={foto} alt={alt} priority={priority} sizes="(min-width: 1024px) 800px, 170vw" className="h-full w-full object-cover object-left-top sm:h-auto" />
      </div>
    </div>
  );
}

/** Foto de uma tela do cardápio num celular. */
export function Celular({ foto, alt, className, priority }: { foto: StaticImageData; alt: string; className?: string; priority?: boolean }) {
  return (
    <div className={cn("overflow-hidden rounded-[34px] border-[7px] border-navy bg-navy shadow-site", className)}>
      <Image src={foto} alt={alt} priority={priority} sizes="260px" className="h-auto w-full rounded-[26px]" />
    </div>
  );
}

const paineis = [
  { id: "vendas", rotulo: "Quanto vendi", foto: relatorios, alt: "Tela de relatórios com pedidos, faturamento e produtos mais vendidos", texto: "Os lanches que mais saem, os dias mais fortes e a comparação com o mês passado." },
  { id: "dinheiro", rotulo: "Quanto sobrou", foto: financas, alt: "Tela do financeiro com total vendido, taxas e valor líquido", texto: "O que você vendeu, o que ficou em taxa e o que sobra, separado por canal." },
];

export function PainelDoDono() {
  const [ativo, setAtivo] = useState(0);
  const p = paineis[ativo];
  return (
    <div className="min-w-0">
      <div role="group" aria-label="Escolha a tela" className="flex flex-wrap justify-center gap-2">
        {paineis.map((x, i) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={i === ativo}
            onClick={() => setAtivo(i)}
            className={cn("min-h-11 rounded-full border px-5 text-sm font-bold transition-colors", i === ativo ? "border-navy bg-navy text-white" : "border-admin-border bg-admin-card hover:border-navy")}
          >
            {x.rotulo}
          </button>
        ))}
      </div>
      <p aria-live="polite" className="mx-auto mt-4 max-w-md text-center text-sm leading-6 text-admin-muted-foreground">{p.texto}</p>
      <Janela key={p.id} foto={p.foto} alt={p.alt} className="mx-auto mt-6 max-w-4xl" />
    </div>
  );
}
