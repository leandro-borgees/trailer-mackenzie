"use client";

import { useSyncExternalStore } from "react";
import { detectarAmbiente, ehAndroid, eventoServe, type Ambiente } from "./instalacao";

interface EventoDeInstalacao extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// O navegador dispara o evento cedo e uma vez por página: guardado aqui, fora de qualquer tela.
let evento: EventoDeInstalacao | null = null;
let manifestDoEvento: string | null = null;
let instalado = false;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((o) => o());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    evento = e as EventoDeInstalacao; // sempre o mais recente
    manifestDoEvento = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.href ?? null;
    instalado = false;
    avisar();
  });
  window.addEventListener("appinstalled", () => {
    evento = null;
    instalado = true;
    avisar();
  });
}

function assinar(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
  };
}

function ambienteAtual(): Ambiente {
  const standalone =
    instalado ||
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return detectarAmbiente(navigator.userAgent, standalone, navigator.maxTouchPoints);
}

async function instalar() {
  const atual = evento;
  if (!atual) return;
  evento = null; // o evento só pode ser usado uma vez
  avisar();
  await atual.prompt();
}

/** `manifest` = o app que a tela quer instalar; sem ele, `podeInstalar` é sempre falso. */
export function useInstalacao(manifest?: string) {
  const ambiente = useSyncExternalStore<Ambiente | null>(assinar, ambienteAtual, () => null);
  const podeInstalar = useSyncExternalStore(
    assinar,
    () => evento !== null && manifest !== undefined && eventoServe(manifestDoEvento, manifest),
    () => false,
  );
  // há evento, mas de outra página: o menu do navegador instala o app certo
  const eventoDeOutro = useSyncExternalStore(assinar, () => evento !== null && !(manifest && eventoServe(manifestDoEvento, manifest)), () => false);
  const android = useSyncExternalStore(assinar, () => ehAndroid(navigator.userAgent), () => false);
  return { ambiente, android, podeInstalar, eventoDeOutro, instalar };
}
