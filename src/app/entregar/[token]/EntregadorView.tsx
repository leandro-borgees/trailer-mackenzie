"use client";

import { useEffect, useState } from "react";
import { Navigation } from "lucide-react";
import { AuthShell } from "@/components/ui/AuthShell";
import { Button } from "@/components/ui/shadcn/button";
import { cn } from "@/lib/cn";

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

// cor do aviso acompanha a situação; o texto diz o que está acontecendo
const COR_AVISO: Record<Estado, string> = {
  parado: "",
  ligando: "bg-sit-pendente-suave text-sit-pendente",
  enviando: "bg-sit-pronto-suave text-sit-pronto",
  sem_conexao: "bg-sit-pendente-suave text-sit-pendente",
  sem_permissao: "bg-sit-erro-suave text-sit-erro",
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
    <AuthShell>
      {estado === "encerrada" || !dados ? (
        <div>
          <p className="w-fit rounded-md bg-sit-concluido-suave px-2 py-0.5 text-sm font-extrabold text-sit-concluido">Encerrada</p>
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight">Entrega encerrada</h1>
          <p className="mt-2 text-admin-muted-foreground">
            Este link não está mais valendo e sua localização não é compartilhada. Se ainda falta entregar, peça um link novo pra loja.
          </p>
        </div>
      ) : (
        <div className="flex h-full flex-col">
          <h1 className="text-2xl font-extrabold tracking-tight">Entrega</h1>
          {dados.loja && <p className="mt-0.5 text-sm text-admin-muted-foreground">{dados.loja}</p>}

          <dl className="mt-4 border-t border-admin-border">
            <div className="flex items-center justify-between gap-3 border-b border-admin-border py-3">
              <dt className="text-sm font-bold">Status</dt>
              <dd className="rounded-md bg-sit-entrega-suave px-2.5 py-1 text-xs font-extrabold text-sit-entrega">Em entrega</dd>
            </div>
            <div className="border-b border-admin-border py-3">
              <dt className="text-sm font-bold text-admin-muted-foreground">Levar para</dt>
              <dd className="mt-1 text-xl font-extrabold leading-snug break-words">{dados.endereco}</dd>
            </div>
            {dados.referencia && (
              <div className="border-b border-admin-border py-3">
                <dt className="text-sm font-bold text-admin-muted-foreground">Referência</dt>
                <dd className="mt-1 break-words">{dados.referencia}</dd>
              </div>
            )}
          </dl>

          <div aria-live="polite" className="mt-5">
            {AVISOS[estado] && <p className={cn("rounded-xl px-4 py-3 text-sm font-bold", COR_AVISO[estado])}>{AVISOS[estado]}</p>}
          </div>

          <div className="pt-6">
            {ligado ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setLigado(false);
                  setEstado("parado");
                }}
                className="h-14 w-full rounded-xl text-base"
              >
                Parar de compartilhar
              </Button>
            ) : (
              <Button type="button" onClick={iniciar} className="h-14 w-full rounded-xl text-base">
                <Navigation /> Iniciar entrega
              </Button>
            )}
            <p className="mt-4 text-center text-sm text-admin-muted-foreground">
              Deixe esta página aberta e a tela ligada até entregar. Se bloquear o celular ou trocar de app, o cliente para de ver você.
            </p>
          </div>
        </div>
      )}
    </AuthShell>
  );
}
