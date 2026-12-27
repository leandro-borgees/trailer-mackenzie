"use client";

import { useEffect } from "react";
// importar o módulo já liga o ouvinte do beforeinstallprompt
import "@/lib/app/instalacao-client";

/** Fica no layout raiz: o login fica fora de /l/<loja> e o evento pode disparar antes do painel. */
export function CapturaInstalacao() {
  useEffect(() => {
    // registrar não pede permissão de nada; só deixa o app instalável e pronto pros avisos
    navigator.serviceWorker?.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
