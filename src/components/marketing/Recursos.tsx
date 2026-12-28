// Os recursos: três cartões curtos (a fila aparece no antes e depois).
// Loja, pedidos e valores são de exemplo.
import Image from "next/image";
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { Logo } from "./Vitrine";
import { loja } from "./exemplo";
import { cn } from "@/lib/cn";
import qr from "../../../public/vitrine/bastidor/qr-balcao.webp";

function Itens({ itens }: { itens: string[] }) {
  return (
    <ul className="mt-5 grid gap-2.5">
      {itens.map((i) => (
        <li key={i} className="flex gap-2.5 leading-6">
          <Check aria-hidden className={"mt-1 size-4 shrink-0 text-admin-muted-foreground"} />
          {i}
        </li>
      ))}
    </ul>
  );
}

/** Cabeçalho de um painel de tela. */
function Tela({ titulo, quando, children, className }: { titulo: string; quando: string; children: ReactNode; className?: string }) {
  return (
    <div role="group" aria-label={`Exemplo de tela: ${titulo}`} className={cn("overflow-hidden rounded-2xl border border-admin-border bg-admin-card text-admin-foreground shadow-site", className)}>
      <p className="flex flex-wrap items-center justify-between gap-2 border-b border-admin-border bg-coluna px-4 py-3">
        <b>{titulo}</b>
        <span className="text-xs text-admin-muted-foreground">{quando}</span>
      </p>
      {children}
    </div>
  );
}

function Cartao({ id, titulo, itens, children }: { id?: string; titulo: string; itens: string[]; children: ReactNode }) {
  return (
    <article id={id} className="flex min-w-0 scroll-mt-28 flex-col rounded-3xl bg-admin-card p-5 shadow-site">
      <h3 className="text-[22px] leading-7 font-extrabold text-balance">{titulo}</h3>
      <Itens itens={itens} />
      <div className="mt-auto pt-5">{children}</div>
    </article>
  );
}

const bandeiras = ["pix", "cartao", "vr", "pluxee", "ticket", "alelo"] as const;
const barras = [22, 30, 38, 55, 100, 88, 46];

export function Recursos() {
  return (
    <div className="mt-6 grid gap-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Cartao titulo="Cardápio com o seu nome" itens={["Link e QR Code da sua loja", "Fotos, adicionais e complementos", "Abre e fecha no seu horário"]}>
          <Image src={qr} alt="Cliente apontando o celular para o QR Code do cardápio no balcão" sizes="(min-width: 1024px) 340px, 100vw" className="aspect-[16/9] w-full rounded-2xl object-cover" />
        </Cartao>
        <Cartao id="pagamento" titulo="Do Pix ao fiado" itens={["Pix ou cartão pelo link", "Vale na sua maquininha, na entrega ou retirada", "Balcão, fiado e cupom fiscal (NFC-e)"]}>
          <ul aria-label="Formas de pagamento" className="grid grid-cols-3 gap-2">
            {bandeiras.map((m) => (
              <li key={m} className="grid h-14 place-items-center overflow-hidden rounded-xl border border-admin-border bg-white">
                {m === "cartao" ? <span className="text-sm font-bold">Cartão</span> : <Logo marca={m} escala={0.9} />}
              </li>
            ))}
          </ul>
        </Cartao>
        <Cartao titulo="A loja na palma da mão" itens={["Ajudante da loja por texto ou voz", "Estoque e ficha técnica", "Relatórios de vendas"]}>
          <Tela titulo="Vendas de hoje" quando={`${loja} · sexta`}>
            <div className="p-4">
              <p className="text-2xl font-extrabold tabular-nums">R$ 2.971,30</p>
              <p className="text-xs">82 pedidos · pico entre 19h e 21h</p>
              <div aria-hidden className="mt-3 flex h-12 items-end gap-1.5">
                {barras.map((h, i) => (
                  <span key={i} className={cn("flex-1 rounded-t", h > 80 ? "bg-mostarda" : "bg-navy/25")} style={{ height: `${h}%` }} />
                ))}
              </div>
            </div>
          </Tela>
        </Cartao>
      </div>
      <p className="text-center text-sm text-admin-muted-foreground">Telas com loja, pedidos e valores de exemplo.</p>
    </div>
  );
}
