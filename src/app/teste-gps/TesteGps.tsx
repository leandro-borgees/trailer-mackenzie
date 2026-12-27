"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/shadcn/button";
import { distanciaKm } from "@/lib/entrega/faixas";

const CHAVE = "teste-gps";
const BURACO_S = 30;

interface Teste {
  inicio: number;
  fim: number | null;
  /** cada leitura do GPS: horário e se o TeiFood estava na tela */
  leituras: { t: number; naTela: boolean }[];
  metros: number;
  semInternet: number;
  recarregou: number;
}

const hora = (ms: number) => new Date(ms).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" });
const tempo = (s: number) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`);

function resumo(t: Teste, agora: number) {
  const fim = t.fim ?? agora;
  const marcos = [t.inicio, ...t.leituras.map((l) => l.t), fim];
  const buracos = marcos.slice(1).flatMap((ate, i) => {
    const s = Math.round((ate - marcos[i]) / 1000);
    return s > BURACO_S ? [{ de: marcos[i], s }] : [];
  });
  return {
    duracao: Math.round((fim - t.inicio) / 1000),
    total: t.leituras.length,
    foraDaTela: t.leituras.filter((l) => !l.naTela).length,
    buracos,
  };
}

function texto(t: Teste, agora: number) {
  const r = resumo(t, agora);
  return [
    "Teste de localização TeiFood",
    `Começou ${hora(t.inicio)} e durou ${tempo(r.duracao)}`,
    `Leituras: ${r.total} (${r.foraDaTela} com o TeiFood fora da tela)`,
    `Distância andada: ${Math.round(t.metros)} m`,
    `Falhas de internet: ${t.semInternet} · Página recarregada: ${t.recarregou}`,
    r.buracos.length ? `Parou ${r.buracos.length} vez(es): ${r.buracos.map((b) => `${hora(b.de)} por ${tempo(b.s)}`).join("; ")}` : `Não ficou nenhuma vez mais de ${BURACO_S} s sem localização`,
    navigator.userAgent,
  ].join("\n");
}

export function TesteGps() {
  const [teste, setTeste] = useState<Teste | null>(null);
  const [rodando, setRodando] = useState(false);
  const [agora, setAgora] = useState(0);
  const [destino, setDestino] = useState("");
  const [aviso, setAviso] = useState("");
  const atual = useRef<Teste | null>(null);

  function guardar(t: Teste | null) {
    atual.current = t;
    setTeste(t ? { ...t } : null);
    setAgora(Date.now());
    if (t) localStorage.setItem(CHAVE, JSON.stringify(t));
    else localStorage.removeItem(CHAVE);
  }

  // o Android pode matar a página em segundo plano: retoma o teste que estava rodando
  useEffect(() => {
    queueMicrotask(() => {
      const salvo = localStorage.getItem(CHAVE);
      if (!salvo || atual.current) return;
      const t = JSON.parse(salvo) as Teste;
      if (!t.fim) t.recarregou += 1;
      guardar(t);
      if (!t.fim) setRodando(true);
    });
  }, []);

  useEffect(() => {
    if (!rodando) return;
    let parou = false;
    let ultimo: { lat: number; lng: number } | null = null;
    let ultimaHora = 0;

    function receber(p: GeolocationPosition) {
      const t = atual.current;
      if (parou || !t || Date.now() - ultimaHora < 3_000 || Date.now() - p.timestamp > 30_000) return;
      ultimaHora = Date.now();
      const aqui = { lat: p.coords.latitude, lng: p.coords.longitude };
      // leitura imprecisa conta como sinal, mas não entra na distância
      if (p.coords.accuracy <= 50) {
        const m = ultimo ? distanciaKm(ultimo, aqui) * 1000 : 0;
        if (!ultimo || m > 8) {
          t.metros += m;
          ultimo = aqui;
        }
      }
      t.leituras.push({ t: ultimaHora, naTela: document.visibilityState === "visible" });
      guardar(t);
      fetch("/favicon.ico", { method: "HEAD", cache: "no-store" }).catch(() => {
        if (atual.current && !parou) atual.current.semInternet += 1;
      });
    }
    const erro = (e: GeolocationPositionError) => {
      if (e.code === e.PERMISSION_DENIED) setAviso("A localização está bloqueada. Libere nas configurações do navegador e recarregue.");
    };
    const opcoes = { enableHighAccuracy: true, maximumAge: 0, timeout: 10_000 };
    const watch = navigator.geolocation.watchPosition(receber, erro, opcoes);
    const relogio = setInterval(() => {
      navigator.geolocation.getCurrentPosition(receber, erro, opcoes);
      setAgora(Date.now());
    }, 5_000);

    let trava: WakeLockSentinel | null = null;
    async function acender() {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      try {
        const nova = await navigator.wakeLock.request("screen");
        if (parou) nova.release();
        else trava = nova;
      } catch {
        // economia de bateria: segue sem a trava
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
  }, [rodando]);

  function comecar() {
    if (!("geolocation" in navigator)) return setAviso("Este navegador não tem localização.");
    setAviso("");
    guardar({ inicio: Date.now(), fim: null, leituras: [], metros: 0, semInternet: 0, recarregou: 0 });
    setRodando(true);
  }

  function parar() {
    setRodando(false);
    if (atual.current) guardar({ ...atual.current, fim: Date.now() });
  }

  const r = teste ? resumo(teste, agora) : null;
  const ultima = teste?.leituras.at(-1)?.t;
  const maps = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destino.trim())}&travelmode=driving&dir_action=navigate`;

  return (
    <main className="admin-theme mx-auto min-h-dvh max-w-md space-y-4 bg-white p-4 text-navy">
      <h1 className="text-2xl font-extrabold">Teste de localização</h1>
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>Toque em <b>Começar teste</b> e permita a localização.</li>
        <li>Escreva um endereço e toque em <b>Abrir o Maps</b>. Inicie a navegação.</li>
        <li>Vá para a tela inicial do celular: o Maps vira uma janelinha.</li>
        <li>Abra o TeiFood de novo, nesta página. O Maps fica por cima.</li>
        <li>Ande uns 10 minutos, com a tela ligada. Depois toque em <b>Parar</b> e em <b>Copiar resultado</b>.</li>
      </ol>

      {!rodando && (
        <Button type="button" onClick={comecar} className="h-14 w-full rounded-xl text-base">
          {teste ? "Começar de novo" : "Começar teste"}
        </Button>
      )}

      <input value={destino} onChange={(e) => setDestino(e.target.value)} placeholder="Endereço para o Maps" aria-label="Endereço para o Maps" className="h-12 w-full rounded-lg border border-admin-border px-3" />
      {destino.trim() && (
        <Button asChild variant="outline" className="h-12 w-full rounded-xl">
          <a href={maps} target="_blank" rel="noopener noreferrer">Abrir o Maps</a>
        </Button>
      )}

      {aviso && <p role="alert" className="rounded-lg bg-sit-erro-suave px-3 py-2 text-sm font-bold text-sit-erro">{aviso}</p>}

      {teste && r && (
        <section className="space-y-1 rounded-xl border border-admin-border p-4 text-sm">
          <p className="text-base font-extrabold">{rodando ? "Testando..." : "Resultado"}</p>
          <p>Tempo: <b>{tempo(r.duracao)}</b></p>
          <p>Leituras: <b>{r.total}</b> ({r.foraDaTela} com o TeiFood fora da tela)</p>
          <p>Andou: <b>{Math.round(teste.metros)} m</b></p>
          {ultima && <p>Última leitura: <b>{hora(ultima)}</b></p>}
          {r.buracos.length === 0 ? (
            <p className="font-extrabold text-sit-pronto">Sem parar até agora.</p>
          ) : (
            <ul className="font-bold text-sit-erro">
              {r.buracos.map((b) => (
                <li key={b.de}>Parou às {hora(b.de)} por {tempo(b.s)}</li>
              ))}
            </ul>
          )}
        </section>
      )}

      {rodando && (
        <Button type="button" variant="outline" onClick={parar} className="h-14 w-full rounded-xl text-base">
          Parar
        </Button>
      )}
      {teste && !rodando && (
        <Button
          type="button"
          onClick={() => navigator.clipboard.writeText(texto(teste, agora)).then(() => setAviso("Copiado. Cole na conversa."), () => setAviso("Não deu para copiar. Mande uma foto da tela."))}
          className="h-14 w-full rounded-xl text-base"
        >
          Copiar resultado
        </Button>
      )}
    </main>
  );
}
