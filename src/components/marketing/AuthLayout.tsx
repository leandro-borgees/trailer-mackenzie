import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { Logo } from "./SiteHeader";
import { ChannelConvergence } from "./Visuals";

/** Login e recuperação de senha do lojista: tela inteira em 2 colunas no computador
 * (formulário + painel visual) e coluna única no celular. NUNCA o cartão de celular. */
export function AuthSplitLayout({ children }: { children: ReactNode }) {
  return (
    <div className="admin-theme grid min-h-dvh overflow-x-clip bg-admin-background text-admin-foreground lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex min-w-0 flex-col px-4 py-5 sm:px-10 lg:px-16">
        <Logo />
        <main className="flex flex-1 items-center py-10">
          <div className="mx-auto w-full max-w-md">{children}</div>
        </main>
        <p className="text-xs text-admin-muted-foreground">© 2026 MesaViva</p>
      </div>
      <aside className="relative hidden overflow-hidden bg-admin-ink p-12 text-admin-ink-foreground lg:flex lg:flex-col lg:justify-center xl:p-16">
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(60%_50%_at_70%_20%,color-mix(in_oklab,var(--admin-primary)_45%,transparent),transparent)]" />
        <div className="relative mx-auto w-full max-w-lg">
          <p className="site-h2 font-extrabold tracking-tight">
            Todos os seus pedidos.
            <br />
            Uma fila só.
          </p>
          <ul className="mt-6 grid gap-3 text-admin-ink-muted">
            {["Cardápio próprio e iFood no mesmo painel", "Pix e cartão direto na sua conta", "Funciona no celular, tablet e computador"].map((t) => (
              <li key={t} className="flex items-center gap-3">
                <span className="grid size-6 place-items-center rounded-full bg-admin-success text-white">
                  <Check className="size-3.5" />
                </span>
                {t}
              </li>
            ))}
          </ul>
          <div className="mt-10 rounded-3xl bg-admin-background p-5 text-admin-foreground">
            <ChannelConvergence />
          </div>
        </div>
      </aside>
    </div>
  );
}
