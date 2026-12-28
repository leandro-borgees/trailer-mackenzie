import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { Logo } from "@/components/marketing/SiteHeader";
import { cn } from "@/lib/cn";
import cena from "../../../public/vitrine/3d/esteira.webp";

const NAV = [
  { href: "/mesaviva#recursos", label: "Recursos" },
  { href: "/mesaviva#duvidas", label: "Dúvidas" },
  { href: "/entrar", label: "Entrar" },
];

export const CANAIS = [
  { origem: "ifood", nome: "iFood" },
  { origem: "99food", nome: "99Food" },
  { origem: "proprio", nome: "Cardápio digital" },
  { origem: "whatsapp", nome: "WhatsApp" },
];

/** Moldura das telas de conta, convite, erro e 404: topo branco com a marca e um
 * cartão sobre o creme do site. `nav` marca as telas do lojista: liga os links do
 * site de venda e, em tela larga, a lanchonete ao lado do cartão. O `PhoneShell`
 * (cartão de 430 px) fica só nas telas de pedido do cliente, onde é proposital. */
export function AuthShell({ children, nav = false }: { children: ReactNode; nav?: boolean }) {
  return (
    <div className="admin-theme flex min-h-dvh flex-col bg-admin-background text-admin-foreground">
      <header className="mv-navy bg-mv-topo flex min-h-[72px] items-center justify-between gap-6 px-4 py-3 text-navy sm:px-7">
        <span className="mv-marca-chega">
          <Logo semLink={!nav} />
        </span>
        {nav && (
          <nav aria-label="Site TeiFood" className="hidden items-center gap-1 md:flex">
            {NAV.map((l) => (
              <Link key={l.href} href={l.href} className="flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-navy no-underline hover:bg-admin-muted">
                {l.label}
              </Link>
            ))}
          </nav>
        )}
      </header>
      <main className={cn("flex flex-1 items-start justify-center bg-(--mv-fundo) px-3.5 py-6 sm:px-5 sm:py-14", nav && "lg:items-center lg:gap-14 lg:py-10")}>
        {nav && (
          <aside className="hidden w-full max-w-[560px] min-w-0 lg:block">
            <p className="font-(family-name:--font-marca) text-[34px] leading-[1.1] font-extrabold tracking-tight text-navy xl:text-[40px]">
              Todo pedido chega à mesma fila.
            </p>
            <Image src={cena} alt="" priority sizes="(min-width: 1024px) 560px, 1px" className="mt-6 h-auto w-full" />
            <ul className="mt-4 flex flex-wrap gap-2">
              {CANAIS.map((c) => (
                <li key={c.origem} className="flex items-center gap-2 rounded-full bg-admin-card px-3 py-1.5 text-sm font-bold text-navy">
                  <ChannelLogo origem={c.origem} altura={18} /> {c.nome}
                </li>
              ))}
            </ul>
          </aside>
        )}
        <div className="mv-cartao-conta w-full max-w-[460px] min-w-0 rounded-2xl border border-admin-border bg-admin-card p-[22px] shadow-(--mv-sombra) sm:p-[30px]">
          {children}
        </div>
      </main>
    </div>
  );
}

export const tituloConta = "text-[25px] leading-tight font-extrabold tracking-tight sm:text-[28px]";
export const linkConta = "inline-flex min-h-11 items-center justify-center gap-1.5 text-sm font-bold text-acao underline underline-offset-2";
