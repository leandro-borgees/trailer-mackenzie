"use client";

import { memo, useEffect, useState, type ReactNode } from "react";

// enquanto fecha, o conteúdo fica como estava: o dado que o montou já foi zerado
const Congelado = memo(
  function Congelado({ children }: { aberta: boolean; children: ReactNode }) {
    return children;
  },
  (_, proximo) => !proximo.aberta,
);

/** Folha do cliente: sobe de baixo (no computador, surge no meio) e sai animada. */
export function Folha({ aberta, onFundo, children }: { aberta: boolean; onFundo?: () => void; children: ReactNode }) {
  const [presente, setPresente] = useState(aberta);
  if (aberta && !presente) setPresente(true);
  useEffect(() => {
    if (aberta || !presente) return;
    const t = setTimeout(() => setPresente(false), 200);
    return () => clearTimeout(t);
  }, [aberta, presente]);
  if (!presente) return null;
  return (
    <div
      className="mv-folha-fundo fixed inset-0 z-50 flex items-end justify-center bg-dark/50 lg:items-center"
      data-fechando={!aberta || undefined}
      onClick={(e) => e.target === e.currentTarget && onFundo?.()}
    >
      <div className="mv-folha-corpo w-full max-w-[480px]">
        <Congelado aberta={aberta}>{children}</Congelado>
      </div>
    </div>
  );
}
