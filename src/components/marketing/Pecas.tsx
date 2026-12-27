"use client";

// Peças do site de venda que se mexem ou que se repetem: botão do WhatsApp,
// conversa de exemplo e carimbos da fidelidade.
import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { cn } from "@/lib/cn";
import { Logo } from "./Vitrine";
import lanche from "../../../public/vitrine/lanche-exemplo.webp";

// número do atendimento (com DDI); a variável de ambiente, se existir, tem preferência
const numero = (process.env.NEXT_PUBLIC_CONTATO_WHATSAPP || "5511943141599").replace(/\D/g, "");
const mensagem = "Olá! Quero conhecer o TeiFood para a minha loja.";
export const linkWhatsapp = `https://wa.me/${numero}?text=${encodeURIComponent(mensagem)}`;

/** `onde` identifica o clique (topo, meio, fim) para quando houver medição de acessos. */
export function BotaoWhatsapp({ onde, className }: { onde: "topo" | "meio" | "fim" | "barra"; className?: string }) {
  return (
    <Button asChild variant="aceitar" className={cn("h-13 rounded-xl px-6 text-base font-extrabold", className)}>
      <a href={linkWhatsapp} target="_blank" rel="noreferrer" data-cta={onde} className="no-underline">
        <Logo marca="whatsapp" className="!size-6 rounded-full bg-white p-0.5" /> Falar no WhatsApp
      </a>
    </Button>
  );
}

/** Marca o bloco quando ele aparece na tela, uma vez. Sem JavaScript, nada fica escondido. */
export function AoAparecer({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [estado, setEstado] = useState<"parado" | "esperando" | "visto">("parado");
  useEffect(() => {
    const el = ref.current;
    // o que já está bem à vista fica como está: só anima o que ainda vai chegar
    if (!el || el.getBoundingClientRect().top < window.innerHeight * 0.8) return;
    const obs = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setEstado("visto");
          obs.disconnect();
        } else setEstado("esperando");
      },
      { rootMargin: "0px 0px -15% 0px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return (
    <div ref={ref} data-estado={estado} className={cn("vt-ver", className)}>
      {children}
    </div>
  );
}

const balao = "vt-fala max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-6";
const doCliente = cn(balao, "justify-self-end rounded-br-md bg-navy text-white");
const daLoja = cn(balao, "justify-self-start rounded-bl-md bg-white");
const espera = (n: number) => ({ animationDelay: `${n * 0.4}s` });

/** Pedido por foto e áudio na conversa com o restaurante, e a comanda que chega na cozinha. */
export function ConversaDeExemplo() {
  return (
    <AoAparecer className="grid items-center gap-5 md:grid-cols-[1.25fr_1fr]">
      <ol aria-label="Conversa de exemplo entre um cliente e o atendente do restaurante" className="grid gap-2.5 rounded-3xl bg-coluna p-4 sm:p-6">
        <li className={cn(doCliente, "p-1.5")} style={espera(0)}>
          <span className="sr-only">Cliente mandou uma foto de um lanche.</span>
          <Image src={lanche} alt="Foto de um hambúrguer enviada pelo cliente" sizes="160px" className="h-auto w-40 rounded-xl" />
        </li>
        <li className={doCliente} style={espera(1)}>
          <span className="flex items-center gap-2" aria-hidden>
            <Play className="size-4 fill-current" />
            {[8, 16, 11, 20, 14, 9, 18, 12, 7, 15, 10].map((h, i) => (
              <span key={i} className="w-[3px] rounded-full bg-white/70" style={{ height: h }} />
            ))}
            <span className="text-xs tabular-nums">0:04</span>
          </span>
          <span className="mt-1.5 block border-t border-white/25 pt-1.5 text-white/90">
            <span className="sr-only">Áudio do cliente, </span>Transcrição: “Quero dois desses, um sem cebola”
          </span>
        </li>
        <li className={daLoja} style={espera(2)}>
          <span className="sr-only">Atendente: </span>Este é o Burger Clássico? São 2, um deles sem cebola, R$ 49,80. Confirmo para retirada?
        </li>
        <li className={doCliente} style={espera(3)}>
          <span className="sr-only">Cliente: </span>Isso, pode fechar
        </li>
        <li className={daLoja} style={espera(4)}>
          <span className="sr-only">Atendente: </span>Fechado! Seu pedido é o #1043.
        </li>
      </ol>
      <div className="vt-fala rounded-2xl border border-admin-border bg-admin-card p-4 shadow-site" style={espera(5)}>
        <p className="text-xs font-semibold text-admin-muted-foreground">Na fila da sua equipe</p>
        <p className="mt-2 flex items-center gap-2 text-sm font-extrabold">
          <Logo marca="whatsapp" className="!size-6" /> WhatsApp
          <span className="ml-auto tabular-nums">#1043</span>
        </p>
        <p className="mt-3 text-sm leading-6">
          2× Burger Clássico
          <br />
          <span className="font-bold text-destaque-solido">1 deles sem cebola</span>
        </p>
        <p className="mt-3 border-t border-admin-border pt-3 text-sm font-bold">Retirada · R$ 49,80</p>
      </div>
    </AoAparecer>
  );
}

/** Cartão de fidelidade em carimbos: 3 de 5 no exemplo, o mesmo da tela real ao lado. */
export function Carimbos() {
  return (
    <AoAparecer>
      <ol aria-label="Exemplo: 3 de 5 pedidos feitos" className="flex items-center justify-center gap-2 sm:gap-3">
        {[1, 2, 3, 4, 5].map((n) => (
          <li
            key={n}
            style={n <= 3 ? { animationDelay: `${n * 0.3}s` } : undefined}
            className={cn("grid size-11 place-items-center rounded-full border-2 text-sm font-extrabold sm:size-12", n <= 3 ? "vt-carimbo border-destaque bg-destaque text-white" : "border-dashed border-admin-border text-admin-muted-foreground")}
          >
            {n}
          </li>
        ))}
      </ol>
    </AoAparecer>
  );
}

/** No celular, o botão fica ao alcance do polegar depois que o topo sai da tela. */
export function BarraWhatsapp() {
  const [mostrar, setMostrar] = useState(false);
  useEffect(() => {
    const topo = document.getElementById("topo");
    const fim = document.getElementById("fim");
    if (!topo || !fim) return;
    const visiveis = new Map<Element, boolean>([[topo, true], [fim, false]]);
    const obs = new IntersectionObserver((es) => {
      es.forEach((e) => visiveis.set(e.target, e.isIntersecting));
      setMostrar(![...visiveis.values()].some(Boolean));
    });
    obs.observe(topo);
    obs.observe(fim);
    return () => obs.disconnect();
  }, []);
  if (!mostrar) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-admin-border bg-admin-card/95 px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] md:hidden">
      <BotaoWhatsapp onde="barra" className="w-full" />
    </div>
  );
}
