"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Loja } from "@/lib/types";

interface LojaContextValue {
  loja: Loja;
  /** Prefixa um caminho com /l/<slug-da-loja-atual> — use pra todo link/redirect interno da loja. */
  href: (path: string) => string;
}

const LojaContext = createContext<LojaContextValue | null>(null);

export function LojaProvider({ loja, children }: { loja: Loja; children: ReactNode }) {
  const value = useMemo<LojaContextValue>(
    () => ({
      loja,
      href: (path: string) => `/l/${loja.slug}${path.startsWith("/") ? path : `/${path}`}`,
    }),
    [loja],
  );

  return <LojaContext.Provider value={value}>{children}</LojaContext.Provider>;
}

export function useLoja() {
  const ctx = useContext(LojaContext);
  if (!ctx) throw new Error("useLoja precisa estar dentro de <LojaProvider>");
  return ctx;
}
