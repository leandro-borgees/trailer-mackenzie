import type { ReactNode } from "react";
import { Logo } from "@/components/marketing/SiteHeader";

/** Casca do super admin: marca e saída no topo, conteúdo na largura do painel. */
export function SuperAdminShell({ acao, children }: { acao?: ReactNode; children: ReactNode }) {
  return (
    <div className="admin-theme min-h-dvh! bg-admin-background pb-10 text-admin-foreground">
      <header className="border-b border-admin-border bg-admin-card">
        <div className="mx-auto flex min-h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-2">
            <Logo semLink />
            <span className="rounded-md bg-lilas px-2 py-0.5 text-xs font-extrabold text-lilas-texto">Super admin</span>
          </div>
          {acao}
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-4 px-4 pt-5 sm:px-8">{children}</main>
    </div>
  );
}
