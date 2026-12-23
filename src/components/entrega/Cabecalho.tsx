import type { ReactNode } from "react";
import { SimboloMesaViva } from "@/components/ui/SimboloMesaViva";

export function CabecalhoEntrega({ children }: { children: ReactNode }) {
  return (
    <header className="flex min-h-16 items-center gap-3 border-b border-admin-border bg-white px-4 py-2">
      <span className="flex shrink-0 items-center gap-2 text-lg font-extrabold text-navy">
        <SimboloMesaViva className="size-7" />
        <span className="max-[430px]:sr-only">MesaViva</span>
      </span>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2 border-l border-admin-border pl-3">{children}</div>
    </header>
  );
}

/** Painel inferior que sobe sobre o mapa. */
export function Folha({ children }: { children: ReactNode }) {
  return (
    <div className="relative z-10 -mt-5 rounded-t-3xl border-t border-admin-border bg-white px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-6px_24px_rgba(20,33,61,.08)] lg:mt-0 lg:rounded-none lg:border-t-0 lg:border-l lg:shadow-none">
      <div aria-hidden className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-black/15 lg:hidden" />
      {children}
    </div>
  );
}
