"use client";

import { useState, useSyncExternalStore } from "react";
import { Download } from "lucide-react";
import { botaoPrincipal, botaoSecundario, cartao } from "@/components/cliente/botoes";
import { useInstalacao } from "@/lib/app/instalacao-client";
import { conviteSilenciado, manifestDoConvite } from "@/lib/app/instalacao";
import { cn } from "@/lib/cn";

const semAssinatura = () => () => {};

function lerDispensa(chave: string): number | null {
  try {
    const v = localStorage.getItem(`app-convite:${chave}`);
    return v ? Number(v) : null;
  } catch {
    return null;
  }
}

function IconeAndroid() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="currentColor">
      <path d="M3 18a9 9 0 0 1 18 0Z" />
      <path d="M7.2 10.5 5 6.8M16.8 10.5 19 6.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <g style={{ fill: "var(--color-acao)" }}>
        <circle cx="8" cy="14.2" r="1.1" />
        <circle cx="16" cy="14.2" r="1.1" />
      </g>
    </svg>
  );
}

/** Convite pra instalar o site como app. `fixo` = item permanente, sem "Agora não".
 * `chave` começando com "painel:" é o app do lojista. */
export function ConviteInstalar({
  chave,
  fixo = false,
  className,
}: {
  chave: string;
  fixo?: boolean;
  className?: string;
}) {
  const { ambiente, android, podeInstalar, eventoDeOutro, instalar } = useInstalacao(manifestDoConvite(chave));
  const painel = chave.startsWith("painel:");
  const silenciado = useSyncExternalStore(semAssinatura, () => conviteSilenciado(lerDispensa(chave), Date.now()), () => true);
  const [dispensado, setDispensado] = useState(false);

  const [comoFazer, setComoFazer] = useState(false);

  if (!android || !ambiente || ambiente === "instalado") return null;
  if (!fixo && (silenciado || dispensado)) return null;

  const texto = podeInstalar
    ? painel
      ? "Instale o painel e abra a loja com um toque."
      : "Instale o app e peça de novo com um toque."
    : ambiente === "embutido"
      ? "Para baixar, abra este link no Chrome."
      : fixo || painel || eventoDeOutro
        ? "Baixe o app TeiFood no seu Android."
        : null;
  if (!texto) return null;

  function dispensar() {
    setDispensado(true);
    try {
      localStorage.setItem(`app-convite:${chave}`, String(Date.now()));
    } catch {
      // sem armazenamento: some só até recarregar
    }
  }

  return (
    <div className={cn(cartao, "p-4", className)}>
      <p className="text-[0.9rem] font-bold">{texto}</p>
      {comoFazer && <p className="mt-1 text-[0.8rem] text-ink-soft">No Chrome, toque nos três pontinhos (⋮) e em Instalar app.</p>}
      {(ambiente !== "embutido" || !fixo) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {ambiente !== "embutido" && (
            <button
              type="button"
              onClick={() => (podeInstalar ? void instalar() : setComoFazer(true))}
              className={cn(botaoPrincipal, "min-h-12 gap-2.5")}
            >
              <IconeAndroid />
              Download TeiFood
              <Download aria-hidden className="size-4" />
            </button>
          )}
          {!fixo && (
            <button type="button" onClick={dispensar} className={cn(botaoSecundario, "min-h-11")}>
              Agora não
            </button>
          )}
        </div>
      )}
    </div>
  );
}
