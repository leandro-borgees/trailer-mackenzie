// O pedido inteiro pelo WhatsApp, em quatro momentos. Conversa de exemplo.
import Image from "next/image";
import { Check, Play } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { AoAparecer } from "./Pecas";
import { Logo } from "./Vitrine";
import { cn } from "@/lib/cn";
import lanche from "../../../public/vitrine/fotos/lanche.jpg";

// um só pedido de exemplo alimenta a conversa e a comanda
const pedido = { numero: "#1043", qtd: 2, item: "Burger Bacon", obs: "um sem cebola", modalidade: "Entrega", total: "R$ 55,80" };
const atraso = (n: number) => `calc(var(--atraso, 0s) + ${n * 0.35}s)`;

function Fala({ de, n, children }: { de: "cliente" | "loja"; n: number; children: ReactNode }) {
  return (
    <li className={cn("vt-fala max-w-[90%] rounded-2xl px-3 py-2 text-[13px] leading-5 text-navy shadow-site", de === "cliente" ? "justify-self-end rounded-br-md bg-salvia" : "justify-self-start rounded-bl-md bg-white")} style={{ animationDelay: atraso(n) }}>
      <span className="sr-only">{de === "cliente" ? "Cliente: " : "Atendente: "}</span>
      {children}
    </li>
  );
}

/** O mesmo pedido da conversa, como chega na fila da loja. */
function Comanda({ n }: { n: number }) {
  return (
    <li className="my-1">
      {/* aparece quando o próprio bilhete chega à tela, não junto com o começo da conversa */}
      <AoAparecer>
        <div className="vt-comanda rounded-xl border-t-4 border-dashed border-navy/25 bg-white p-3 text-navy shadow-lg" style={{ animationDelay: atraso(n) }}>
          <p className="text-[11px] font-semibold text-admin-muted-foreground">Na fila da sua loja</p>
          <p className="mt-1 flex items-center justify-between gap-2 text-sm font-extrabold">
            <span className="flex items-center gap-1.5">
              <Logo marca="whatsapp" escala={0.75} /> WhatsApp
            </span>
            <span className="rounded-full bg-navy px-2 py-0.5 text-[11px] text-white">Novo</span>
          </p>
          <p className="text-[11px] text-admin-muted-foreground">Pedido de exemplo {pedido.numero}</p>
          <p className="mt-2 text-sm font-extrabold">
            {pedido.qtd}× {pedido.item}
          </p>
          <p className="text-sm font-bold">Obs.: {pedido.obs}</p>
          <p className="mt-2 flex justify-between border-t border-admin-border pt-2 text-xs font-bold">
            <span>{pedido.modalidade}</span>
            <span className="tabular-nums">{pedido.total}</span>
          </p>
        </div>
      </AoAparecer>
    </li>
  );
}

const passos: { titulo: string; texto: string; conversa: ReactNode }[] = [
  {
    titulo: "Ele pede",
    texto: "Por texto, áudio ou foto, do jeito que fala.",
    conversa: (
      <>
        <li className="vt-fala w-[85%] max-w-60 justify-self-end rounded-2xl rounded-br-md bg-salvia p-1 shadow-site" style={{ animationDelay: atraso(0) }}>
          <Image src={lanche} alt="Foto enviada pelo cliente: hambúrguer com carne, queijo e bacon" sizes="240px" className="h-auto w-full rounded-xl" />
        </li>
        <Fala de="cliente" n={1}>
          <span className="flex items-center gap-1.5">
            <Play aria-hidden className="size-3.5 fill-current" />
            <span aria-hidden className="flex items-center gap-[3px]">
              {[6, 12, 8, 15, 10, 6, 13, 9].map((h, i) => (
                <span key={i} className="w-[3px] rounded-full bg-navy/50" style={{ height: h }} />
              ))}
            </span>
          </span>
          “Quero dois desses, {pedido.obs}”
        </Fala>
        <Fala de="loja" n={2}>
          Anotei: {pedido.qtd} {pedido.item}, {pedido.obs} 😊 É para entrega ou retirada?
        </Fala>
        <Fala de="cliente" n={3}>
          {pedido.modalidade}
        </Fala>
      </>
    ),
  },
  {
    titulo: "Ele paga",
    texto: "Pix ali na conversa, ou cartão por um link.",
    conversa: (
      <>
        <Fala de="loja" n={0}>
          Ficou {pedido.total} com a entrega. Pix ou cartão?
        </Fala>
        <Fala de="cliente" n={1}>Pix</Fala>
        <Fala de="loja" n={2}>
          Aqui está o seu Pix 👇
          <span aria-hidden className="mt-2 block rounded-lg bg-coluna px-2 py-1.5 font-mono text-[11px]">00020126580014br.gov…</span>
          <span aria-hidden className="mt-1.5 block rounded-lg border border-navy/30 py-1.5 text-center text-xs font-bold">Copiar código Pix</span>
        </Fala>
        <Fala de="cliente" n={3}>Paguei!</Fala>
      </>
    ),
  },
  {
    titulo: "Ele é avisado",
    texto: "Sem precisar perguntar, e sem você parar para responder.",
    conversa: (
      <>
        <Fala de="loja" n={0}>Pagamento confirmado ✅</Fala>
        <Comanda n={1.6} />
        <Fala de="loja" n={3}>A loja aceitou e já está preparando o seu pedido 👨‍🍳</Fala>
        <Fala de="cliente" n={4}>Obrigado!</Fala>
      </>
    ),
  },
  {
    titulo: "Ele recebe",
    texto: "Em casa ou no balcão, ele sabe a hora certa.",
    conversa: (
      <>
        <li className="justify-self-center text-[11px] font-bold text-admin-muted-foreground">Se for entrega</li>
        <Fala de="loja" n={0}>
          Seu pedido saiu para entrega 🛵
          <span aria-hidden className="mt-2 block rounded-lg border border-rota py-1.5 text-center text-xs font-bold text-rota">Acompanhar no mapa</span>
        </Fala>
        <Fala de="cliente" n={1}>Oba, vou ficar de olho 👀</Fala>
        <li className="my-1 justify-self-center text-[11px] font-semibold text-admin-muted-foreground">ou, se for retirada</li>
        <Fala de="loja" n={2}>Seu pedido está pronto, pode retirar ✅</Fala>
        <Fala de="cliente" n={3}>Estou indo!</Fala>
      </>
    ),
  },
];

const garantias = ["Sem menu de robô nem “digite 1”", "Faz o pedido do começo ao fim, sozinho", "Atende vários clientes ao mesmo tempo", "O pedido pago cai direto na sua fila"];

export function Atendente() {
  return (
    <>
      <div className="grid gap-8 lg:grid-cols-[1.25fr_.75fr] lg:items-end lg:gap-12">
        <div>
          <h2 className="text-[31px] leading-[1.12] font-extrabold text-balance sm:text-[52px]">
            <span className="block">Chegou mensagem?</span> <span className="block text-mostarda">Ele tira o pedido e cobra.</span>
          </h2>
          <p className="mt-5 max-w-xl text-lg leading-8 text-pretty text-white/85">É o seu atendente virtual no WhatsApp. Atendimento 100% humanizado: conversa como gente e avisa cada passo, sozinho.</p>
        </div>
        <ul className="grid gap-3 border-t border-white/20 pt-6 font-semibold sm:grid-cols-2 lg:grid-cols-1 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
          {garantias.map((g) => (
            <li key={g} className="flex items-center gap-3">
              <Check aria-hidden className="size-5 shrink-0 text-mostarda" />
              {g}
            </li>
          ))}
        </ul>
      </div>
      <ol className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {passos.map((p, i) => (
          <li key={p.titulo} className="tf-passo flex flex-col rounded-3xl bg-coluna p-3 text-admin-foreground" style={{ "--ordem": i } as CSSProperties}>
            <div className="px-2 pt-2 pb-4">
              <h3 className="flex items-center gap-2.5 text-lg font-extrabold">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-mostarda text-sm">{i + 1}</span>
                {p.titulo}
              </h3>
              <p className="mt-2 text-sm leading-6 text-admin-muted-foreground">{p.texto}</p>
            </div>
            <AoAparecer className="flex flex-1">
              <ul aria-label={`Conversa de exemplo: ${p.titulo}`} className="grid w-full content-start gap-2 rounded-2xl bg-palco-2 p-2.5">
                {p.conversa}
              </ul>
            </AoAparecer>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-center text-sm text-white/70">Conversa e pedido de exemplo.</p>
    </>
  );
}
