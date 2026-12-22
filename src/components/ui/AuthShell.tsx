import type { ReactNode } from "react";
import { Logo } from "@/components/marketing/SiteHeader";

/** Moldura das telas de conta, convite, erro, 404 e do link do entregador: tela
 * inteira e responsiva na identidade MesaViva, marca no topo, cartão centralizado
 * no computador e de borda a borda no celular. O `PhoneShell` (cartão de 430 px)
 * fica só nas telas de pedido do cliente, onde é proposital. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="admin-theme flex min-h-dvh! flex-col bg-admin-background text-admin-foreground">
      <header className="border-b border-admin-border bg-admin-card px-4 py-2 sm:px-8">
        <Logo semLink />
      </header>
      <main className="flex flex-1 items-start justify-center sm:items-center sm:px-8 sm:py-10">
        <div className="w-full max-w-md bg-admin-card px-4 py-8 max-sm:flex-1 max-sm:self-stretch sm:rounded-2xl sm:border sm:border-admin-border sm:p-9">
          {children}
        </div>
      </main>
    </div>
  );
}
