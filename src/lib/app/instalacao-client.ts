"use client";

import { useSyncExternalStore } from "react";
import { detectarAmbiente, type Ambiente } from "./instalacao";

interface EventoDeInstalacao extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// O navegador dispara o evento cedo e uma vez por página: guardado aqui, fora de qualquer tela.
let evento: EventoDeInstalacao | null = null;
let instalado = false;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((o) => o());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    evento = e as EventoDeInstalacao; // sempre o mais recente (cada manifest tem o seu)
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
  return detectarAmbiente(navigator.userAgent, standalone);
}

async function instalar() {
  const atual = evento;
  if (!atual) return;
  evento = null; // o evento só pode ser usado uma vez
  avisar();
  await atual.prompt();
}

export function useInstalacao() {
  const ambiente = useSyncExternalStore<Ambiente | null>(assinar, ambienteAtual, () => null);
  const podeInstalar = useSyncExternalStore(assinar, () => evento !== null, () => false);
  return { ambiente, podeInstalar, instalar };
}
