"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";

// cada tela monta o seu menu: a posição anterior fica aqui pra pílula ter de onde deslizar
const ultima: Record<string, number> = {};

/** Destaque que desliza até a aba ativa. O pai precisa ser `relative` e ter `total` colunas iguais. */
export function PilulaMenu({ menu, total, ativa, className }: { menu: string; total: number; ativa: number; className?: string }) {
  const [posicao, setPosicao] = useState(() => (typeof window === "undefined" ? ativa : (ultima[menu] ?? ativa)));
  useEffect(() => {
    ultima[menu] = ativa;
    // dois quadros: o navegador precisa pintar a posição antiga antes de transicionar
    let segundo = 0;
    const primeiro = requestAnimationFrame(() => {
      segundo = requestAnimationFrame(() => setPosicao(ativa));
    });
    return () => {
      cancelAnimationFrame(primeiro);
      cancelAnimationFrame(segundo);
    };
  }, [menu, ativa]);
  if (ativa < 0 || posicao < 0) return null;

  return (
    <span aria-hidden className="mv-pilula pointer-events-none absolute inset-y-0 left-0 flex justify-center" style={{ width: `${100 / total}%`, transform: `translateX(${posicao * 100}%)` }}>
      <span className={cn("h-full w-full max-w-20 rounded-2xl", className)} />
    </span>
  );
}
