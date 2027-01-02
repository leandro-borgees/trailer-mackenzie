import type { ReactNode } from "react";
import Link from "next/link";
import { Logo } from "@/components/marketing/SiteHeader";
import { cn } from "@/lib/cn";

const NAV = [
  { id: "lojas", href: "/super-admin", rotulo: "Lojas" },
  { id: "vendas", href: "/super-admin/vendas", rotulo: "Vendas" },
  { id: "nova", href: "/super-admin/nova", rotulo: "Nova loja" },
  { id: "saude", href: "/super-admin/saude", rotulo: "Saúde do sistema" },
] as const;

/** Casca do super admin: marca, navegação e saída no topo navy, conteúdo na largura do painel. */
export function SuperAdminShell({ ativa, acao, children }: { ativa: (typeof NAV)[number]["id"]; acao?: ReactNode; children: ReactNode }) {
  return (
    <div className="admin-theme min-h-dvh bg-admin-background pb-[calc(2.5rem+env(safe-area-inset-bottom))] text-admin-foreground">
      <header className="mv-navy bg-mv-topo text-navy">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 px-4 sm:px-6 md:min-h-[72px]">
          <div className="flex min-h-16 min-w-0 flex-1 items-center gap-2">
            <Logo semLink />
            <span className="whitespace-nowrap rounded-md bg-acao-suave px-2 py-0.5 text-xs font-extrabold">Super admin</span>
          </div>
          <nav aria-label="Super admin" className="order-last flex w-full gap-1 pb-2 md:order-none md:w-auto md:pb-0">
            {NAV.map((i) => (
              <Link
                key={i.id}
                href={i.href}
                aria-current={i.id === ativa ? "page" : undefined}
                className={cn(
                  "flex min-h-11 flex-auto items-center justify-center whitespace-nowrap rounded-lg px-3 text-sm font-bold no-underline",
                  i.id === ativa ? "bg-destaque-suave text-navy" : "text-ink-soft hover:bg-admin-muted hover:text-navy",
                )}
              >
                {i.rotulo}
              </Link>
            ))}
          </nav>
          {acao}
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-4 px-3.5 pt-5 sm:px-6 sm:pt-7">{children}</main>
    </div>
  );
}
