"use client";

// Peças do site de venda que se mexem ou que se repetem: botão do WhatsApp,
// carimbos da fidelidade.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { cn } from "@/lib/cn";
import { MENSALIDADE } from "@/lib/marketing/planos";
import { Logo } from "./Vitrine";

// número do atendimento (com DDI); a variável de ambiente, se existir, tem preferência
const numero = (process.env.NEXT_PUBLIC_CONTATO_WHATSAPP || "5511943141599").replace(/\D/g, "");
const mensagem = "Olá! Quero conhecer o TeiFood para a minha loja.";
export const linkWhatsapp = `https://wa.me/${numero}?text=${encodeURIComponent(mensagem)}`;

/** `onde` identifica o clique (topo, meio, fim) para quando houver medição de acessos. */
export function BotaoWhatsapp({ onde, className, texto = "Falar no WhatsApp" }: { onde: "topo" | "menu" | "meio" | "fim" | "barra"; className?: string; texto?: string }) {
  return (
    <Button asChild variant="aceitar" className={cn("h-13 rounded-xl px-6 text-base font-extrabold", className)}>
      <a href={linkWhatsapp} target="_blank" rel="noreferrer" data-cta={onde} className="no-underline">
        <Logo marca="whatsapp" className="!size-6 rounded-full bg-white p-0.5" /> {texto}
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

/** Os três receios de quem vai contratar, respondidos junto do botão. */
export function Vantagens({ className }: { className?: string }) {
  return (
    <ul className={cn("grid gap-2 text-left text-sm leading-5", className)}>
      {[
        [`Planos a partir de ${MENSALIDADE} por mês.`, "Pagamento online: R$ 0,85 por pedido, mais a taxa do Mercado Pago."],
        ["Começo acompanhado.", "Vídeos curtos e suporte no WhatsApp."],
        ["No seu número comercial.", "O atendente responde pelo WhatsApp da loja."],
      ].map(([titulo, texto]) => (
        <li key={titulo} className="flex gap-2">
          <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-ganho" strokeWidth={3} />
          <span>
            <b>{titulo}</b> <span className="text-admin-muted-foreground">{texto}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Cartão de fidelidade em carimbos: 3 de 5 no exemplo, o mesmo da tela real ao lado. */
export function Carimbos() {
  return (
    <AoAparecer>
      <ol aria-label="Exemplo: 3 de 5 pedidos feitos" className="mx-auto grid max-w-sm grid-cols-5 justify-items-center gap-2 sm:gap-3">
        {[1, 2, 3, 4, 5].map((n) => (
          <li
            key={n}
            style={n === 3 ? { animationDelay: "0.3s" } : undefined}
            className={cn("grid aspect-square w-full max-w-12 place-items-center rounded-full border-2 text-sm font-extrabold", n <= 3 ? "border-mostarda bg-mostarda text-navy" : "border-dashed border-navy/30 text-admin-muted-foreground", n === 3 && "vt-carimbo")}
          >
            {n <= 3 ? <Check aria-hidden className="size-5" strokeWidth={3} /> : n}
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
