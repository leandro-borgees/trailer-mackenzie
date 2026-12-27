"use client";

import { useEffect, type RefObject } from "react";

function marcar(t: HTMLElement) {
  const ativa = t.querySelector<HTMLElement>('[aria-current="true"], [aria-selected="true"]');
  if (!ativa) return void delete t.dataset.indicador;
  t.style.setProperty("--ind-x", `${ativa.offsetLeft}px`);
  t.style.setProperty("--ind-l", `${ativa.offsetWidth}px`);
  t.dataset.indicador = "";
}

/** Mede a aba ativa e guarda posição e largura no próprio trilho; o CSS desliza o fundo até lá. */
export function useIndicador(trilho: RefObject<HTMLElement | null>, chave: unknown) {
  useEffect(() => {
    const t = trilho.current;
    if (!t) return;
    const medir = () => marcar(t);
    medir();
    // fontes e fotos chegam depois e mudam a largura
    const vigia = new ResizeObserver(medir);
    Array.from(t.children).forEach((f) => vigia.observe(f));
    return () => vigia.disconnect();
  }, [trilho, chave]);
}
