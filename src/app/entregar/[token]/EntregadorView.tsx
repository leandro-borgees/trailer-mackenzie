"use client";

import { useEffect, useState } from "react";
import { PhoneShell } from "@/components/ui/PhoneShell";

type Estado = "parado" | "ligando" | "enviando" | "sem_conexao" | "sem_permissao" | "encerrada";

const INTERVALO_MS = 5_000;
// parado no semáforo o GPS não emite posição nova: reenviamos a última pra o cliente não ver "desatualizada"
const REENVIO_MS = 20_000;

const AVISOS: Record<Estado, string> = {
  parado: "",
  ligando: "Procurando o GPS...",
  enviando: "O cliente está vendo você no mapa.",
  sem_conexao: "Sem internet ou sem sinal de GPS. Tentando de novo...",
  sem_permissao: "A localização está bloqueada. Libere a localização para este site nas configurações do navegador e recarregue a página.",
  encerrada: "",
};

export function EntregadorView({
  token,
  dados,
}: {
  token: string;
  dados: { loja: string; endereco: string; referencia: string | null } | null;
}) {
  const [ligado, setLigado] = useState(false);
  const [estado, setEstado] = useState<Estado>(dados ? "parado" : "encerrada");

  useEffect(() => {
    if (!ligado) return;

    let ultima: { lat: number; lng: number } | null = null;
    let enviadaEm = 0;
    let pendente = false;
    let enviando = false;
    let parou = false;

    async function enviar() {
      if (parou || enviando || !ultima) return;
      const desde = Date.now() - enviadaEm;
      if (desde < (pendente ? INTERVALO_MS : REENVIO_MS)) return;
      enviando = true;
      pendente = false;
      enviadaEm = Date.now();
      try {
        const res = await fetch("/api/entrega/rastreio/posicao", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, ...ultima }),
        });
        if (parou) return;
        if (res.status === 410) {
          setEstado("encerrada");
          setLigado(false);
        } else if (res.ok) {
          setEstado("enviando");
        } else {
          pendente = true;
          setEstado("sem_conexao");
        }
      } catch {
        pendente = true;
        if (!parou) setEstado("sem_conexao");
      } finally {
        enviando = false;
      }
    }

    const watch = navigator.geolocation.watchPosition(
      (p) => {
        ultima = { lat: p.coords.latitude, lng: p.coords.longitude };
        pendente = true;
        enviar();
      },
      (erro) => {
        if (erro.code === erro.PERMISSION_DENIED) {
          setEstado("sem_permissao");
          setLigado(false);
        } else {
          setEstado("sem_conexao");
        }
      },
      { enableHighAccuracy: true, maximumAge: 5_000 },
    );
    const relogio = setInterval(enviar, INTERVALO_MS);

    // mantém a tela acesa: com ela apagada o navegador para de entregar o GPS
    let trava: WakeLockSentinel | null = null;
    async function acender() {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      try {
        const nova = await navigator.wakeLock.request("screen");
        if (parou) nova.release();
        else trava = nova;
      } catch {
        // economia de bateria etc.: segue sem a trava
      }
    }
    acender();
    document.addEventListener("visibilitychange", acender);

    return () => {
      parou = true;
      navigator.geolocation.clearWatch(watch);
      clearInterval(relogio);
      document.removeEventListener("visibilitychange", acender);
      trava?.release().catch(() => {});
    };
  }, [ligado, token]);

  function iniciar() {
    if (!("geolocation" in navigator)) {
      setEstado("sem_permissao");
      return;
    }
    setEstado("ligando");
    setLigado(true);
  }

  return (
    <PhoneShell>
      <div className="flex min-h-dvh flex-col px-6 py-10">
        {estado === "encerrada" || !dados ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <h1 className="font-display text-2xl font-bold">Entrega encerrada</h1>
            <p className="mt-2 max-w-64 text-[0.9rem] text-ink-soft">
              Este link não está mais valendo e sua localização não é compartilhada. Se ainda falta entregar, peça um link novo pra loja.
            </p>
          </div>
        ) : (
          <>
            {dados.loja && <p className="text-[0.8rem] font-bold text-ink-soft">{dados.loja}</p>}
            <h1 className="mt-1 font-display text-2xl font-bold">Entrega</h1>
            <div className="mt-5 rounded-xl border border-line bg-card px-4 py-3.5">
              <p className="text-[0.75rem] font-extrabold uppercase text-ink-soft">Levar para</p>
              <p className="mt-1 text-[1rem] font-bold text-dark">{dados.endereco}</p>
              {dados.referencia && <p className="mt-1 text-[0.88rem] text-ink-soft">Referência: {dados.referencia}</p>}
            </div>

            <div aria-live="polite" className="mt-6 text-center">
              {AVISOS[estado] && (
                <p className={estado === "enviando" ? "text-[0.95rem] font-extrabold text-green" : "text-[0.9rem] font-bold text-ink-soft"}>
                  {AVISOS[estado]}
                </p>
              )}
            </div>

            <div className="mt-auto pt-8">
              <p className="mb-4 text-center text-[0.8rem] text-ink-soft">
                Deixe esta página aberta e a tela ligada até entregar. Se bloquear o celular ou trocar de app, o cliente para de ver você.
              </p>
              {ligado ? (
                <button
                  type="button"
                  onClick={() => {
                    setLigado(false);
                    setEstado("parado");
                  }}
                  className="cartao-suave w-full rounded-full py-4 text-[1rem] font-extrabold text-dark"
                >
                  Parar de compartilhar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={iniciar}
                  className="w-full rounded-full bg-orange py-4 text-[1rem] font-extrabold text-white active:bg-orange-deep"
                >
                  Iniciar entrega
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </PhoneShell>
  );
}
