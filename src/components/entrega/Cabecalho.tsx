import type { ReactNode } from "react";
import { LogoTeiFood, SimboloTeiFood } from "@/components/ui/MarcaTeiFood";
import { cn } from "@/lib/cn";

export function CabecalhoEntrega({ children }: { children: ReactNode }) {
  return (
    <header className="flex min-h-16 items-center gap-3 border-b border-admin-border bg-white px-4 py-2">
      <span className="flex shrink-0 items-center">
        <SimboloTeiFood className="size-7 min-[431px]:hidden" />
        <LogoTeiFood className="h-6 max-[430px]:hidden" />
      </span>
      {children && <div className="flex min-w-0 flex-1 items-center justify-end gap-2 border-l border-admin-border pl-3">{children}</div>}
    </header>
  );
}

/** Painel inferior que sobe sobre o mapa; `solta` = sem mapa, vira conteúdo comum. */
export function Folha({ children, solta }: { children: ReactNode; solta?: boolean }) {
  return (
    <div className={cn("relative z-10 -mt-5 rounded-t-3xl border-t border-admin-border bg-white px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-6px_24px_rgb(74_44_29/8%)] lg:mt-0 lg:rounded-none lg:border-t-0 lg:border-l lg:shadow-none", solta && "mt-0 border-t-0 shadow-none lg:border-l-0")}>
      {!solta && <div aria-hidden className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-borda-forte lg:hidden" />}
      {children}
    </div>
  );
}
