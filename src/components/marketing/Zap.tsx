// A conversa de WhatsApp dos exemplos: cabeçalho da loja, fundo com desenhos,
// balões com horário e o campo de mensagem. Só desenho, nada é enviado.
import Image from "next/image";
import { Camera, CheckCheck, Mic, Paperclip, Smile } from "lucide-react";
import type { ReactNode } from "react";
import { Logo } from "./Vitrine";
import { loja } from "./exemplo";
import { cn } from "@/lib/cn";
import avatar from "../../../public/vitrine/bastidor/chapa.webp";

export function Fala({ de, hora, children, className }: { de: "cliente" | "loja"; hora: string; children: ReactNode; className?: string }) {
  const meu = de === "cliente";
  return (
    <li className={cn("vt-fala tf-balao relative max-w-[88%] rounded-lg px-2.5 pt-1.5 pb-1 text-[15px] leading-[1.4] text-navy shadow-sm", meu ? "tf-balao-saida justify-self-end rounded-tr-none bg-zap-saida" : "tf-balao-entrada justify-self-start rounded-tl-none bg-white", className)}>
      <span className="sr-only">{meu ? "Cliente: " : "Loja: "}</span>
      {children}
      <span className="ml-2 flex items-center justify-end gap-1 text-[11px] leading-4 text-admin-muted-foreground tabular-nums">
        {hora}
        {meu && <CheckCheck aria-hidden className="size-4 text-zap-check" />}
      </span>
    </li>
  );
}

export function Conversa({ rotulo, dia, children, campo = true, className }: { rotulo: string; dia: string; children: ReactNode; campo?: boolean; className?: string }) {
  return (
    <figure aria-label={rotulo} className={cn("w-full overflow-hidden rounded-[30px] border-[7px] border-navy bg-navy text-navy shadow-xl", className)}>
      <div className="overflow-hidden rounded-[23px]">
        <div className="flex items-center gap-2.5 bg-zap-topo px-3 py-2.5 text-white">
          <Image src={avatar} alt="" sizes="40px" className="size-10 shrink-0 rounded-full object-cover" />
          <p className="min-w-0 flex-1 leading-tight">
            <b className="block truncate text-base">{loja}</b>
            <span className="text-xs">online</span>
          </p>
          <span className="rounded-full bg-white p-1">
            <Logo marca="whatsapp" escala={0.73} />
          </span>
        </div>
        <div className="tf-zap-fundo px-2.5 py-3">
          <p className="relative mx-auto mb-2 w-fit rounded-md bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-admin-muted-foreground">{dia}</p>
          <ul className="relative grid gap-1.5">{children}</ul>
          {campo && (
            <div aria-hidden className="relative mt-3 flex items-center gap-2">
              <span className="flex min-h-11 flex-1 items-center gap-2 rounded-full bg-white px-3 text-[15px] text-admin-muted-foreground">
                <Smile className="size-5" />
                <span className="flex-1">Mensagem</span>
                <Paperclip className="size-5" />
                <Camera className="size-5" />
              </span>
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-zap-topo text-white">
                <Mic className="size-5" />
              </span>
            </div>
          )}
        </div>
      </div>
    </figure>
  );
}
