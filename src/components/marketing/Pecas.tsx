"use client";

// Peças do site de venda que se mexem ou que se repetem: botão do WhatsApp,
// fila de pedidos de exemplo, conversa de exemplo e carimbos da fidelidade.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Globe, Store } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { cn } from "@/lib/cn";
import { Logo, type MARCAS } from "./Vitrine";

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

function Origem({ marca }: { marca: keyof typeof MARCAS | "cardapio" | "balcao" }) {
  if (marca === "cardapio" || marca === "balcao") {
    const Icone = marca === "cardapio" ? Globe : Store;
    return <Icone aria-hidden className="size-5 text-destaque" />;
  }
  return <Logo marca={marca} className="!size-6" />;
}

// pedidos de exemplo (nomes inventados); o do cardápio é o mesmo acompanhado na seção "Pedidos"
const fila = [
  { origem: "ifood", canal: "iFood", numero: "#8454", cliente: "Bruno", itens: "1× Cheeseburger Clássico", como: "Retirada" },
  { origem: "food99", canal: "99Food", numero: "#7312", cliente: "Marina", itens: "1× Duplo Cheddar", como: "Entrega" },
  { origem: "whatsapp", canal: "WhatsApp", numero: "#1043", cliente: "Ana", itens: "1× X-Bacon, 1× Coca", como: "Retirada" },
  { origem: "cardapio", canal: "Seu cardápio", numero: "#1038", cliente: "Camila", itens: "2× Frango Grill", como: "Entrega" },
] as const;

/** O momento da página: os canais chegando numa fila só. Termina parado e legível. */
export function FilaDeExemplo({ className }: { className?: string }) {
  return (
    <div className={cn("rounded-2xl border border-admin-border bg-admin-card p-3 text-left shadow-site sm:p-4", className)}>
      <p className="flex items-center justify-between gap-2 px-1 text-sm font-extrabold">
        Fila de pedidos
        <span className="text-xs font-semibold text-admin-muted-foreground">Exemplo</span>
      </p>
      <ol className="mt-3 grid gap-2">
        {fila.map((p, i) => (
          <li key={p.numero} className="vt-pedido flex items-center gap-3 rounded-xl border border-admin-border bg-white px-3 py-2.5" style={{ animationDelay: `${0.35 + i * 0.55}s` }}>
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-coluna">
              <Origem marca={p.origem} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-extrabold">{p.canal} · {p.cliente}</span>
              <span className="block truncate text-xs text-admin-muted-foreground">{p.itens}</span>
            </span>
            <span className="text-right text-xs font-bold tabular-nums">
              {p.numero}
              <span className="block font-semibold text-admin-muted-foreground">{p.como}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

const conversa = [
  { de: "cliente", texto: "Oi, me vê um X-Bacon sem cebola e uma Coca" },
  { de: "loja", texto: "Anotado: 1 X-Bacon sem cebola e 1 Coca, R$ 34,90. Vai retirar ou quer entrega?" },
  { de: "cliente", texto: "Vou retirar" },
  { de: "loja", texto: "Pronto, Ana! Seu pedido é o #1043." },
] as const;

/** Pedido por conversa e o que chega na cozinha. */
export function ConversaDeExemplo() {
  return (
    <AoAparecer className="grid items-center gap-5 sm:grid-cols-[1.25fr_1fr]">
      <ol aria-label="Conversa de exemplo" className="grid gap-2.5 rounded-3xl bg-coluna p-4 sm:p-6">
        {conversa.map((m, i) => (
          <li
            key={i}
            style={{ animationDelay: `${i * 0.45}s` }}
            className={cn("vt-fala max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-6", m.de === "cliente" ? "justify-self-end rounded-br-md bg-navy text-white" : "justify-self-start rounded-bl-md bg-white")}
          >
            <span className="sr-only">{m.de === "cliente" ? "Cliente: " : "Loja: "}</span>
            {m.texto}
          </li>
        ))}
      </ol>
      <div className="vt-fala rounded-2xl border border-admin-border bg-admin-card p-4 shadow-site" style={{ animationDelay: "2.1s" }}>
        <p className="text-xs font-semibold text-admin-muted-foreground">Na tela da sua equipe</p>
        <p className="mt-2 flex items-center gap-2 text-sm font-extrabold">
          <Logo marca="whatsapp" className="!size-6" /> WhatsApp · Ana
          <span className="ml-auto tabular-nums">#1043</span>
        </p>
        <p className="mt-3 text-sm leading-6">1× X-Bacon <span className="font-bold text-destaque">sem cebola</span><br />1× Coca</p>
        <p className="mt-3 border-t border-admin-border pt-3 text-sm font-bold">Retirada · R$ 34,90</p>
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
