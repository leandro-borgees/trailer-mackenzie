"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Menu, X } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { SimboloMesaViva } from "@/components/ui/SimboloMesaViva";
import { cn } from "@/lib/cn";
import { PERIODO_PADRAO, PLANO_PADRAO, queryEscolha } from "@/lib/marketing/planos";

/** Destino do "Assinar agora": já com o plano mais escolhido selecionado. */
export const HREF_ASSINAR = `/mesaviva/assinar?${queryEscolha({ plano: PLANO_PADRAO, periodo: PERIODO_PADRAO })}`;

/** Marca: símbolo branco sobre navy e o nome. `claro` = nome branco, para
 * cabeçalhos navy. `semLink` nas telas que o cliente final ou o entregador
 * também veem (não leva ao site de vendas). */
export function Logo({ semLink = false, claro = false }: { semLink?: boolean; claro?: boolean }) {
  const marca = (
    <>
      <span className="bg-mv-topo grid size-9 place-items-center rounded-lg text-white">
        <SimboloMesaViva className="size-[18px]" />
      </span>
      <span className={cn("text-lg font-extrabold tracking-tight sm:text-xl", claro ? "text-white" : "text-admin-foreground")}>MesaViva</span>
    </>
  );
  const cls = "flex min-h-11 w-fit shrink-0 items-center gap-2.5 no-underline";
  if (semLink) return <span className={cls}>{marca}</span>;
  return (
    <Link href="/mesaviva" className={cls} aria-label="MesaViva — início">
      {marca}
    </Link>
  );
}

const anchors = [
  { href: "/mesaviva#recursos", label: "Recursos" },
  { href: "/mesaviva#planos", label: "Planos" },
  { href: "/mesaviva#duvidas", label: "Dúvidas" },
];

/** Cabeçalho fixo: "Entrar" e "Assinar agora" sempre no canto direito; no celular, menu em tela cheia. */
export function SiteHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-40 border-b bg-admin-card",
        scrolled || open ? "border-admin-border" : "border-transparent",
      )}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-4 sm:h-[72px] sm:px-8">
        <Logo />
        <nav className="hidden items-center gap-1 md:flex" aria-label="Seções">
          {anchors.map((a) => (
            <a key={a.href} href={a.href} className="rounded-lg px-3 py-2.5 text-sm font-semibold text-admin-muted-foreground no-underline transition-colors hover:text-admin-foreground">
              {a.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <Link href="/mesaviva/entrar" className="hidden min-h-11 items-center rounded-lg px-4 text-sm font-bold text-admin-foreground no-underline hover:bg-admin-muted sm:inline-flex">
            Entrar
          </Link>
          <Button asChild className="h-11 rounded-lg px-3 font-bold sm:px-4">
            <Link href={HREF_ASSINAR} className="no-underline">Assinar agora</Link>
          </Button>
          <Button variant="ghost" size="icon" className="size-11 md:hidden" aria-label={open ? "Fechar menu" : "Abrir menu"} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </Button>
        </div>
      </div>
    </header>
      {/* fora do <header>: o backdrop-blur dele viraria o bloco de referência do `fixed` */}
      {open && (
        <div className="fixed inset-x-0 top-16 bottom-0 z-30 overflow-y-auto bg-admin-card px-4 pt-4 pb-8 md:hidden">
          <nav className="grid gap-1" aria-label="Menu">
            {anchors.map((a) => (
              <a key={a.href} href={a.href} onClick={() => setOpen(false)} className="flex min-h-14 items-center border-b border-admin-border text-xl font-extrabold text-admin-foreground no-underline">
                {a.label}
              </a>
            ))}
          </nav>
          <div className="mt-8 grid gap-3">
            <Button asChild className="h-14 rounded-xl text-base font-bold">
              <Link href={HREF_ASSINAR} onClick={() => setOpen(false)} className="no-underline">
                Assinar agora <ArrowRight />
              </Link>
            </Button>
            <Button asChild variant="outline" className="h-14 rounded-xl text-base font-bold">
              <Link href="/mesaviva/entrar" onClick={() => setOpen(false)} className="no-underline">Entrar na minha conta</Link>
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-admin-border bg-admin-card">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-8 md:grid-cols-[1fr_auto] md:items-center">
        <div>
          <Logo />
          <p className="mt-3 max-w-sm text-sm text-admin-muted-foreground">Todos os seus pedidos numa fila só. Feito para quem vive o balcão.</p>
        </div>
        <nav className="flex flex-wrap gap-x-6 gap-y-1 text-sm font-semibold" aria-label="Rodapé">
          {anchors.map((a) => (
            <a key={a.href} href={a.href} className="flex min-h-11 items-center text-admin-muted-foreground no-underline hover:text-admin-foreground">
              {a.label}
            </a>
          ))}
          <Link href="/mesaviva/entrar" className="flex min-h-11 items-center text-admin-muted-foreground no-underline hover:text-admin-foreground">
            Entrar
          </Link>
        </nav>
      </div>
      <div className="border-t border-admin-border">
        <p className="mx-auto max-w-7xl px-4 py-5 text-xs text-admin-muted-foreground sm:px-8">© 2026 MesaViva. Valores exibidos são ilustrativos.</p>
      </div>
    </footer>
  );
}
