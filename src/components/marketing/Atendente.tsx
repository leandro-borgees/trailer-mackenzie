// O pedido inteiro pelo WhatsApp, em quatro momentos. Conversa de exemplo.
import Image from "next/image";
import { Check, Play } from "lucide-react";
import type { ReactNode } from "react";
import { AoAparecer } from "./Pecas";
import { Logo } from "./Vitrine";
import { cn } from "@/lib/cn";
import lanche from "../../../public/vitrine/lanche-exemplo.webp";

function Fala({ de, n, children }: { de: "cliente" | "loja"; n: number; children: ReactNode }) {
  return (
    <li className={cn("vt-fala max-w-[90%] rounded-2xl px-3 py-2 text-[13px] leading-5", de === "cliente" ? "justify-self-end rounded-br-md bg-navy text-white" : "justify-self-start rounded-bl-md bg-white text-navy shadow-site")} style={{ animationDelay: `${n * 0.35}s` }}>
      <span className="sr-only">{de === "cliente" ? "Cliente: " : "Atendente: "}</span>
      {children}
    </li>
  );
}

const passos: { titulo: string; texto: string; conversa: ReactNode }[] = [
  {
    titulo: "Ele pede",
    texto: "Por texto, áudio ou foto, do jeito que fala.",
    conversa: (
      <>
        <li className="vt-fala justify-self-end rounded-2xl rounded-br-md bg-navy p-1">
          <Image src={lanche} alt="Foto de um hambúrguer enviada pelo cliente" sizes="110px" className="h-auto w-28 rounded-xl" />
        </li>
        <Fala de="cliente" n={1}>
          <span className="flex items-center gap-1.5">
            <Play aria-hidden className="size-3.5 fill-current" />
            <span aria-hidden className="flex items-center gap-[3px]">
              {[6, 12, 8, 15, 10, 6, 13, 9].map((h, i) => (
                <span key={i} className="w-[3px] rounded-full bg-white/70" style={{ height: h }} />
              ))}
            </span>
          </span>
          “Quero dois desses, um sem cebola”
        </Fala>
        <Fala de="loja" n={2}>Anotei: 2 Burger Clássico, um sem cebola 😊 É para entrega ou retirada?</Fala>
        <Fala de="cliente" n={3}>Entrega</Fala>
      </>
    ),
  },
  {
    titulo: "Ele paga",
    texto: "Pix ali na conversa, ou cartão por um link.",
    conversa: (
      <>
        <Fala de="loja" n={0}>Ficou R$ 55,80 com a entrega. Pix ou cartão?</Fala>
        <Fala de="cliente" n={1}>Pix</Fala>
        <Fala de="loja" n={2}>
          Aqui está o seu Pix 👇
          <span aria-hidden className="mt-2 block rounded-lg bg-coluna px-2 py-1.5 font-mono text-[11px]">00020126580014br.gov…</span>
          <span aria-hidden className="mt-1.5 block rounded-lg bg-mostarda py-1.5 text-center text-xs font-bold">Copiar código Pix</span>
        </Fala>
      </>
    ),
  },
  {
    titulo: "Ele é avisado",
    texto: "Sem precisar perguntar, e sem você parar para responder.",
    conversa: (
      <>
        <Fala de="loja" n={0}>Pagamento confirmado ✅</Fala>
        <Fala de="loja" n={1}>A loja aceitou e já está preparando o seu pedido 👨‍🍳</Fala>
        <Fala de="cliente" n={2}>Obrigado!</Fala>
      </>
    ),
  },
  {
    titulo: "Ele recebe",
    texto: "Em casa ou no balcão, ele sabe a hora certa.",
    conversa: (
      <>
        <Fala de="loja" n={0}>
          Seu pedido saiu para entrega 🛵
          <span aria-hidden className="mt-2 block rounded-lg bg-mostarda py-1.5 text-center text-xs font-bold">Acompanhar no mapa</span>
        </Fala>
        <li className="my-1 justify-self-center text-[11px] font-semibold text-admin-muted-foreground">se for retirada</li>
        <Fala de="loja" n={1}>Seu pedido está pronto, pode retirar ✅</Fala>
      </>
    ),
  },
];

const garantias = ["Sem menu de robô nem “digite 1”", "Faz o pedido do começo ao fim, sozinho", "Atende vários clientes ao mesmo tempo", "O pedido pago cai direto na sua fila"];

export function Atendente() {
  return (
    <>
      <div className="mx-auto max-w-3xl text-center">
        <Logo marca="whatsapp" escala={1.8} className="mx-auto rounded-full bg-white p-1" />
        <h2 className="mt-5 text-[34px] leading-[1.1] font-extrabold tracking-tight text-balance sm:text-[50px]">Um atendente virtual que vende por você no WhatsApp.</h2>
        <p className="mt-5 text-lg leading-8 text-balance text-white/85">Atendimento 100% humanizado: ele conversa como gente, tira o pedido, cobra e avisa cada passo, sozinho.</p>
      </div>
      <AoAparecer className="mt-10">
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {passos.map((p, i) => (
            <li key={p.titulo} className="flex flex-col rounded-3xl bg-coluna p-3 text-admin-foreground">
              <div className="px-2 pt-2 pb-4">
                <h3 className="flex items-center gap-2.5 text-lg font-extrabold">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-mostarda text-sm">{i + 1}</span>
                  {p.titulo}
                </h3>
                <p className="mt-2 text-sm leading-6 text-admin-muted-foreground">{p.texto}</p>
              </div>
              <ul aria-label={`Conversa de exemplo: ${p.titulo}`} className="grid flex-1 content-start gap-2 rounded-2xl bg-palco-2 p-2.5">
                {p.conversa}
              </ul>
            </li>
          ))}
        </ol>
      </AoAparecer>
      <ul className="mx-auto mt-8 grid max-w-3xl gap-3 font-semibold sm:grid-cols-2">
        {garantias.map((g) => (
          <li key={g} className="flex items-center gap-3">
            <Check aria-hidden className="size-5 shrink-0 text-mostarda" />
            {g}
          </li>
        ))}
      </ul>
    </>
  );
}
