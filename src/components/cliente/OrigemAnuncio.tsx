"use client";

import { useEffect } from "react";
import { anuncioValido, chaveAnuncio, guardarAnuncio, PARAMETRO } from "@/lib/ads/atribuicao";

/** Lembra de qual anúncio a pessoa veio, pro lojista ver quantos pedidos ele trouxe. */
export function OrigemAnuncio({ lojaId }: { lojaId: string }) {
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get(PARAMETRO);
    if (!anuncioValido(id)) return;
    try {
      localStorage.setItem(chaveAnuncio(lojaId), guardarAnuncio(id));
    } catch {
      // aba anônima sem armazenamento: o pedido só não é atribuído
    }
  }, [lojaId]);
  return null;
}
