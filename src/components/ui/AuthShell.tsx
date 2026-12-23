import type { ReactNode } from "react";
import Link from "next/link";
import { Logo } from "@/components/marketing/SiteHeader";

const NAV = [
  { href: "/mesaviva#recursos", label: "Recursos" },
  { href: "/mesaviva#planos", label: "Planos" },
  { href: "/mesaviva#duvidas", label: "Dúvidas" },
  { href: "/mesaviva/entrar", label: "Entrar" },
];

/** Moldura das telas de conta, convite, erro, 404 e do link do entregador: topo
 * navy com a marca e um cartão centralizado sobre fundo neutro. `nav` liga os
 * links do site de venda (telas do lojista, só no computador). O `PhoneShell`
 * (cartão de 430 px) fica só nas telas de pedido do cliente, onde é proposital. */
export function AuthShell({ children, nav = false }: { children: ReactNode; nav?: boolean }) {
  return (
    <div className="admin-theme flex min-h-dvh flex-col bg-admin-background text-admin-foreground">
      <header className="mv-navy bg-mv-topo flex min-h-[72px] items-center justify-between gap-6 px-4 py-3 text-white sm:px-7">
        <Logo semLink={!nav} claro />
        {nav && (
          <nav aria-label="Site MesaViva" className="hidden items-center gap-1 md:flex">
            {NAV.map((l) => (
              <Link key={l.href} href={l.href} className="flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-white no-underline hover:bg-white/10">
                {l.label}
              </Link>
            ))}
          </nav>
        )}
      </header>
      <main className="flex flex-1 items-start justify-center bg-linear-145 from-coluna to-admin-background to-60% px-3.5 py-6 sm:px-5 sm:py-14">
        <div className="w-full max-w-[460px] min-w-0 rounded-mv border border-admin-border bg-admin-card p-[22px] shadow-(--mv-sombra) sm:p-[30px]">
          {children}
        </div>
      </main>
    </div>
  );
}

export const tituloConta = "text-[25px] leading-tight font-extrabold tracking-tight sm:text-[28px]";
export const linkConta = "inline-flex min-h-11 items-center justify-center gap-1.5 text-sm font-bold text-acao underline underline-offset-2";
