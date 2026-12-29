"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bike, ChevronRight, CircleHelp, CreditCard, Gift, LayoutGrid, Menu, MessagesSquare, X } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { BotaoWhatsapp } from "./Pecas";
import { EMPRESA } from "@/app/empresa/_conteudo";

/** Logo da plataforma. `semLink` nas telas que o cliente final ou o entregador
 * também veem (não leva ao site de vendas). */
export function Logo({ semLink = false }: { semLink?: boolean }) {
  const marca = (
    // eslint-disable-next-line @next/next/no-img-element -- logo pequeno, já no tamanho final
    <img src="/marca/logo.webp" alt="TeiFood" width={128} height={36} className="h-9 w-auto" />
  );
  const cls = "flex min-h-11 w-fit shrink-0 items-center gap-2.5 no-underline";
  if (semLink) return <span className={cls}>{marca}</span>;
  return (
    <Link href="/" className={cls} aria-label="TeiFood — início">
      {marca}
    </Link>
  );
}

const anchors = [
  { href: "#atendente", label: "Atendente", resumo: "Atende e vende no WhatsApp", icone: MessagesSquare },
  { href: "#fidelidade", label: "Fidelidade", resumo: "Cashback e carimbos para voltar", icone: Gift },
  { href: "#entrega", label: "Entrega", resumo: "Entregador no mapa, ao vivo", icone: Bike },
  { href: "#recursos", label: "Recursos", resumo: "Tudo o que o sistema faz", icone: LayoutGrid },
  { href: "#pagamento", label: "Pagamentos", resumo: "Pix, cartão e vale", icone: CreditCard },
  { href: "#duvidas", label: "Dúvidas", resumo: "Respostas antes de começar", icone: CircleHelp },
];

/** Cabeçalho fixo: "Entrar" sempre no canto direito; no celular, menu em tela cheia. */
export function SiteHeader() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
    <header className="mv-navy fixed inset-x-0 top-0 z-40 bg-admin-background px-3 pt-3 pb-2">
      <div className="mx-auto flex h-[60px] max-w-[1200px] items-center justify-between gap-4 rounded-full border border-admin-border bg-admin-card pr-2 pl-4 shadow-site sm:pl-6 lg:gap-8">
        <Logo />
        <nav className="hidden min-w-0 items-center lg:flex" aria-label="Seções">
          {anchors.map((a) => (
            <a key={a.href} href={a.href} className="shrink-0 rounded-lg px-2.5 py-3 text-sm font-semibold whitespace-nowrap text-admin-muted-foreground no-underline transition-colors hover:bg-admin-muted hover:text-navy">
              {a.label}
            </a>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
          <Link href="/entrar" className="hidden h-11 shrink-0 items-center px-2 text-sm font-bold whitespace-nowrap text-navy no-underline underline-offset-4 hover:underline sm:flex">
            Entrar
          </Link>
          <Button asChild variant="outline" className="h-11 shrink-0 rounded-full border-navy/70 px-4 text-sm font-bold whitespace-nowrap text-navy hover:bg-admin-muted sm:px-5">
            <Link href="/teifood/criar-conta" className="no-underline">Criar conta</Link>
          </Button>
          <BotaoWhatsapp onde="topo" className="hidden h-11 shrink-0 text-sm whitespace-nowrap xl:inline-flex" />
          <Button variant="ghost" size="icon" className="size-11 text-navy hover:bg-admin-muted lg:hidden" aria-label={open ? "Fechar menu" : "Abrir menu"} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </Button>
        </div>
      </div>
    </header>
      {/* fora do <header>: o backdrop-blur dele viraria o bloco de referência do `fixed` */}
      {open && (
        <div className="fixed inset-x-0 top-0 bottom-0 z-[35] flex flex-col overflow-y-auto bg-(--mv-fundo) px-3 pt-[84px] pb-[max(1rem,env(safe-area-inset-bottom))] lg:hidden">
          <nav className="shrink-0 overflow-hidden rounded-3xl border border-admin-border bg-admin-card" aria-label="Menu">
            {anchors.map(({ href, label, resumo, icone: Icone }) => (
              <a key={href} href={href} onClick={() => setOpen(false)} className="flex min-h-16 items-center gap-3 border-b border-admin-border px-3 py-2 text-navy no-underline last:border-b-0 active:bg-admin-muted">
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-palco">
                  <Icone aria-hidden className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-(family-name:--font-marca) text-base leading-tight font-bold">{label}</span>
                  <span className="block text-[0.8125rem] leading-snug text-admin-muted-foreground">{resumo}</span>
                </span>
                <ChevronRight aria-hidden className="size-5 shrink-0 text-admin-muted-foreground" />
              </a>
            ))}
          </nav>
          <div className="mt-auto grid shrink-0 gap-2.5 pt-4" onClick={() => setOpen(false)}>
            <BotaoWhatsapp onde="menu" className="h-14 w-full rounded-2xl text-base max-sm:h-14" />
            <Button asChild variant="outline" className="h-14 max-sm:h-14 rounded-2xl border-navy bg-admin-card text-base font-bold text-navy">
              <Link href="/entrar" className="no-underline">Entrar na minha conta</Link>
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
      <div className="mx-auto grid max-w-[1120px] gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1fr_auto] md:items-center">
        <div>
          <Logo />
          <p className="mt-3 max-w-sm text-sm text-admin-muted-foreground">Sua operação inteira num lugar só. Feito para quem vive o balcão.</p>
        </div>
        <nav className="flex flex-wrap gap-x-6 gap-y-1 text-sm font-semibold" aria-label="Rodapé">
          {anchors.map((a) => (
            <a key={a.href} href={a.href} className="flex min-h-11 items-center text-admin-muted-foreground no-underline hover:text-admin-foreground">
              {a.label}
            </a>
          ))}
          <Link href="/entrar" className="flex min-h-11 items-center text-admin-muted-foreground no-underline hover:text-admin-foreground">
            Entrar
          </Link>
        </nav>
      </div>
      <div className="border-t border-admin-border">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-2 px-4 py-5 text-xs text-admin-muted-foreground sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-6">
          <p>© 2026 TeiFood · {EMPRESA.nome} · CNPJ {EMPRESA.cnpj}</p>
          <p className="flex flex-wrap gap-x-4">
            {[
              ["Privacidade", "/empresa/privacidade"],
              ["Termos de uso", "/empresa/termos"],
              [EMPRESA.whatsapp, EMPRESA.whatsappLink],
              [EMPRESA.email, `mailto:${EMPRESA.email}`],
            ].map(([rotulo, href]) => (
              <a key={href} href={href} className="flex min-h-11 items-center text-admin-muted-foreground underline underline-offset-4">
                {rotulo}
              </a>
            ))}
          </p>
        </div>
      </div>
    </footer>
  );
}
