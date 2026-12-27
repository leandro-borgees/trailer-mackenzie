"use client";

import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { arrastavel } from "./arrastar";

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
  const corpo = useRef<HTMLDivElement>(null);
  const fundoRef = useRef(onFundo);
  useEffect(() => {
    fundoRef.current = onFundo;
  });
  // só a folha que fecha tocando fora também fecha puxando pra baixo
  const puxavel = !!onFundo;
  useEffect(() => {
    const el = corpo.current;
    if (!el || !aberta || !presente || !puxavel) return;
    el.style.transform = "";
    return arrastavel(el, "y", () => fundoRef.current?.());
  }, [aberta, presente, puxavel]);
  if (!presente) return null;
  return (
    <div
      className="mv-folha-fundo fixed inset-0 z-50 flex items-end justify-center bg-dark/50 lg:items-center"
      data-fechando={!aberta || undefined}
      onClick={(e) => e.target === e.currentTarget && onFundo?.()}
    >
      <div ref={corpo} className="mv-folha-corpo w-full max-w-[480px]">
        <Congelado aberta={aberta}>{children}</Congelado>
      </div>
    </div>
  );
}
