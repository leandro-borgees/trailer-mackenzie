"use client";

import { useEffect, useState } from "react";
import { CircleCheck, Navigation, ShoppingBag, Store } from "lucide-react";
import { MapaCliente, type PontoMapa } from "@/components/mapa/MapaCliente";
import { CabecalhoEntrega, Folha } from "@/components/entrega/Cabecalho";
import { distanciaKm } from "@/lib/entrega/faixas";
import { OCORRENCIAS } from "@/lib/entrega/ocorrencias";
import type { DadosEntregador } from "@/lib/entrega/links";
import { Button } from "@/components/ui/shadcn/button";
import { cn } from "@/lib/cn";

type Estado = "parado" | "ligando" | "enviando" | "sem_conexao" | "sem_gps" | "precisao_baixa" | "falha_envio" | "sem_permissao" | "sem_suporte" | "encerrada";

const INTERVALO_MS = 5_000;
// parado no semáforo o GPS não emite posição nova: pedimos uma leitura nova antes de reenviar
const REENVIO_MS = 20_000;
// leitura pior que isto (raio em metros) não vira posição no mapa do cliente
const PRECISAO_MAX_M = 150;
// sem leitura boa por este tempo, avisamos o entregador em vez de dizer que o cliente está vendo
const SEM_BOA_MS = 30_000;

const CINZA = "bg-sit-concluido-suave text-sit-concluido";
const AMBAR = "bg-sit-preparo-suave text-sit-preparo";
const VERMELHO = "bg-sit-erro-suave text-sit-erro";

// selo no mapa, aviso abaixo do endereço e cores (ponto do selo e caixa do aviso) de cada situação
const SITUACOES: Record<Estado, { selo: string; aviso: string; ponto: string; cor: string }> = {
  parado: { selo: "Localização desligada", aviso: "", ponto: "bg-sit-concluido", cor: "" },
  ligando: { selo: "Procurando o GPS...", aviso: "Procurando o GPS...", ponto: "bg-sit-concluido", cor: CINZA },
  enviando: { selo: "Localização compartilhada", aviso: "O cliente está vendo você no mapa.", ponto: "bg-sit-pronto", cor: "bg-sit-pronto-suave text-sit-pronto" },
  sem_conexao: { selo: "Sem internet", aviso: "Sem internet. O cliente vê sua última posição. Tentando de novo...", ponto: "bg-sit-preparo", cor: AMBAR },
  sem_gps: { selo: "Sem sinal de GPS", aviso: "Sem sinal de GPS. Vá para um lugar aberto; tentando de novo...", ponto: "bg-sit-preparo", cor: AMBAR },
  precisao_baixa: { selo: "GPS impreciso", aviso: "O sinal está impreciso e o mapa do cliente não está atualizando. Vá para um lugar aberto.", ponto: "bg-sit-preparo", cor: AMBAR },
  falha_envio: { selo: "Falha no envio", aviso: "Não consegui enviar sua posição. Tentando de novo...", ponto: "bg-sit-preparo", cor: AMBAR },
  sem_permissao: { selo: "Localização bloqueada", aviso: "A localização está bloqueada. Libere a localização para este site nas configurações do navegador e recarregue a página.", ponto: "bg-sit-erro", cor: VERMELHO },
  sem_suporte: { selo: "Sem GPS neste aparelho", aviso: "Este navegador não informa a localização. Abra o link no Chrome do celular.", ponto: "bg-sit-erro", cor: VERMELHO },
  encerrada: { selo: "", aviso: "", ponto: "", cor: "" },
};

export function EntregadorView({ token, dados }: { token: string; dados: DadosEntregador | null }) {
  const [ligado, setLigado] = useState(false);
  const [estado, setEstado] = useState<Estado>(dados ? "parado" : "encerrada");
  const [aqui, setAqui] = useState<{ lat: number; lng: number } | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [problema, setProblema] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [registrado, setRegistrado] = useState(false);
  const [entregue, setEntregue] = useState(false);

  async function enviarAcao(caminho: string, corpo: object): Promise<boolean> {
    if (ocupado) return false;
    setOcupado(true);
    setAviso("");
    setRegistrado(false);
    try {
      const r = await fetch(`/api/entrega/rastreio/${caminho}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, ...corpo }) });
      if (r.ok) return true;
      setAviso(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Não deu certo. Tente de novo.");
    } catch {
      setAviso("Sem internet. Tente de novo.");
    } finally {
      setOcupado(false);
    }
    return false;
  }

  useEffect(() => {
    if (!ligado) return;

    let ultima: { lat: number; lng: number } | null = null;
    let enviadaEm = 0;
    let pendente = false;
    let enviando = false;
    let parou = false;
    let boaEm = Date.now();

    async function enviar() {
      if (parou || enviando || !ultima) return;
      const desde = Date.now() - enviadaEm;
      // sem leitura nova não há o que enviar: o cliente vê "última posição às ..."
      if (!pendente || desde < INTERVALO_MS) return;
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
          setEstado("falha_envio");
        }
      } catch {
        pendente = true;
        if (!parou) setEstado("sem_conexao");
      } finally {
        enviando = false;
      }
    }

    function receber(p: GeolocationPosition) {
      if (parou || Date.now() - p.timestamp > 30_000) return;
      if (p.coords.accuracy > PRECISAO_MAX_M) {
        // uma leitura ruim no meio de boas não muda o aviso
        if (Date.now() - boaEm > SEM_BOA_MS) setEstado("precisao_baixa");
        return;
      }
      boaEm = Date.now();
      ultima = { lat: p.coords.latitude, lng: p.coords.longitude };
      setAqui(ultima);
      pendente = true;
      enviar();
    }
    const watch = navigator.geolocation.watchPosition(
      receber,
      (erro) => {
        if (erro.code === erro.PERMISSION_DENIED) {
          setEstado("sem_permissao");
          setLigado(false);
        } else {
          setEstado("sem_gps");
        }
      },
      { enableHighAccuracy: true, maximumAge: 5_000 },
    );
    const relogio = setInterval(() => {
      if (!pendente && Date.now() - enviadaEm >= REENVIO_MS) {
        navigator.geolocation.getCurrentPosition(receber, () => !parou && setEstado("sem_gps"), { enableHighAccuracy: true, maximumAge: 0, timeout: 10_000 });
      } else enviar();
    }, INTERVALO_MS);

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
    const caiu = () => {
      pendente = false;
      setEstado("sem_conexao");
    };
    const voltou = () => {
      pendente = false;
      navigator.geolocation.getCurrentPosition(receber, () => !parou && setEstado("sem_gps"), { enableHighAccuracy: true, maximumAge: 0, timeout: 10_000 });
    };
    window.addEventListener("offline", caiu);
    window.addEventListener("online", voltou);

    return () => {
      parou = true;
      navigator.geolocation.clearWatch(watch);
      clearInterval(relogio);
      document.removeEventListener("visibilitychange", acender);
      window.removeEventListener("offline", caiu);
      window.removeEventListener("online", voltou);
      trava?.release().catch(() => {});
    };
  }, [ligado, token]);

  function iniciar() {
    if (!("geolocation" in navigator)) {
      setEstado("sem_suporte");
      return;
    }
    setEstado("ligando");
    setLigado(true);
  }

  if (!dados || estado === "encerrada" || entregue)
    return (
      <main className="admin-theme mx-auto min-h-dvh max-w-md bg-white text-navy">
        <CabecalhoEntrega>{null}</CabecalhoEntrega>
        <div className="p-6">
          <h1 className="text-2xl font-extrabold">{entregue ? "Entrega confirmada" : "Entrega encerrada"}</h1>
          <p className="mt-2 text-admin-muted-foreground">
            {entregue ? "Obrigado. Sua localização não é mais compartilhada." : "Este link não está mais valendo e sua localização não é compartilhada. Se ainda falta entregar, peça um link novo pra loja."}
          </p>
        </div>
      </main>
    );

  const destino = dados.destino;
  // navega pelo TEXTO do endereço que o cliente digitou; a coordenada é só da cotação
  const consulta = encodeURIComponent(dados.endereco.split(" - CEP")[0]);
  const pontos: PontoMapa[] = [
    ...(dados.pontoLoja ? [{ id: "loja", ...dados.pontoLoja, tipo: "loja" as const, rotulo: dados.loja }] : []),
    ...(destino ? [{ id: "destino", ...destino, tipo: "destino" as const, rotulo: "Destino" }] : []),
    ...(aqui ? [{ id: "eu", ...aqui, tipo: "entregador" as const, rotulo: "Você" }] : []),
  ];
  const km = aqui && destino ? distanciaKm(aqui, destino) : null;
  const concluir = dados.podeConcluir && (
    <>
      {aviso && !problema && <p role="alert" className="rounded-lg bg-sit-erro-suave px-3 py-2 text-sm font-bold text-sit-erro">{aviso}</p>}
      {confirmando ? (
        <div className="flex gap-2">
          <Button
            type="button"
            variant="aceitar"
            disabled={ocupado}
            onClick={async () => {
              if (await enviarAcao("entregue", {})) {
                setLigado(false);
                setEntregue(true);
              }
            }}
            className="h-14 flex-1 rounded-xl text-base"
          >
            {ocupado ? "Confirmando..." : "Sim, entreguei"}
          </Button>
          <Button type="button" variant="outline" onClick={() => setConfirmando(false)} className="h-14 rounded-xl">
            Voltar
          </Button>
        </div>
      ) : (
        <Button type="button" variant={ligado ? "aceitar" : "outline"} onClick={() => setConfirmando(true)} className="h-14 w-full rounded-xl text-base">
          <CircleCheck /> Entreguei
        </Button>
      )}
    </>
  );

  return (
    <main className="admin-theme mx-auto min-h-dvh max-w-md bg-white text-navy lg:max-w-5xl">
      <CabecalhoEntrega>
        <h1 className="truncate font-extrabold">Entrega #{dados.numero}</h1>
        <span className="shrink-0 rounded-full bg-sit-entrega-suave px-3 py-1 text-xs font-extrabold text-sit-entrega">Em rota</span>
      </CabecalhoEntrega>
      <div className="lg:grid lg:grid-cols-[1.3fr_1fr] lg:items-stretch">
        <div className="relative">
          {pontos.length > 0 ? (
            <MapaCliente pontos={pontos} rota={dados.rota?.linha} foco={{ chave: aqui ? "comigo" : "parado" }} className="h-[36dvh] min-h-60 lg:h-full lg:min-h-[34rem]" />
          ) : (
            <p className="bg-admin-muted p-6 text-center text-sm font-bold">Este endereço não tem ponto no mapa. Use Abrir navegação.</p>
          )}
          <p aria-live="polite" className={cn("absolute left-3 top-3 z-[500] flex max-w-[75%] items-center gap-2 rounded-full bg-white px-3 py-2 text-xs font-bold shadow-md", !pontos.length && "static mx-3 mb-6")}>
            <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", SITUACOES[estado].ponto)} />
            {SITUACOES[estado].selo}
          </p>
        </div>
        <Folha>
          <h2 className="text-2xl font-extrabold tracking-tight">Próxima parada</h2>
          <p className="mt-2 text-lg font-extrabold">{dados.cliente}</p>
          <p className="break-words text-sm text-admin-muted-foreground">{dados.endereco}</p>
          {dados.referencia && <p className="mt-1 break-words text-sm font-bold">Referência: {dados.referencia}</p>}
          {dados.cobrar && <p className="mt-2 rounded-lg border-2 border-admin-destructive px-3 py-2 text-base font-extrabold break-words text-admin-destructive">{dados.cobrar}</p>}
          {(dados.rota || km !== null) && (
            <p className="mt-2 text-sm font-extrabold tabular-nums">
              {dados.rota ? `${dados.rota.km.toFixed(1).replace(".", ",")} km · ${dados.rota.min} min (estimativa)` : `${km!.toFixed(1).replace(".", ",")} km em linha reta`}
            </p>
          )}
          {SITUACOES[estado].aviso && <p role="status" className={cn("mt-3 rounded-xl px-4 py-3 text-sm font-bold", SITUACOES[estado].cor)}>{SITUACOES[estado].aviso}</p>}

          {/* compartilhando, o próximo passo é entregar: o botão sobe e ganha a cor de ação */}
          <div className="mt-4 flex flex-col gap-2.5">
            {ligado && concluir}
            {!ligado && (
              <Button type="button" onClick={iniciar} className="h-14 w-full rounded-xl text-base">
                <Navigation /> Compartilhar localização
              </Button>
            )}
            <Button asChild variant="outline" className="h-14 w-full rounded-xl text-base">
              <a href={`https://www.google.com/maps/dir/?api=1&destination=${consulta}&travelmode=driving`} target="_blank" rel="noopener noreferrer">
                <Navigation /> Abrir navegação
              </a>
            </Button>
            <a href={`https://waze.com/ul?q=${consulta}&navigate=yes`} target="_blank" rel="noopener noreferrer" className="self-center py-2 text-sm font-bold underline">
              Abrir no Waze
            </a>
            {dados.telefoneLoja && (
              <Button asChild variant="outline" className="h-12 w-full rounded-xl text-base">
                <a href={`tel:${dados.telefoneLoja}`}>
                  <Store /> Ligar para a loja
                </a>
              </Button>
            )}
            {!ligado && concluir}
          </div>

          <div className="mt-4 border-t border-admin-border pt-4">
            <p className="flex items-center gap-2 font-extrabold">
              <ShoppingBag className="size-5" /> Pedido #{dados.numero}
            </p>
            <ul className="mt-1 text-sm text-admin-muted-foreground">
              {dados.itens.map((i, n) => (
                <li key={n}>
                  {i.quantidade}× {i.nome}
                </li>
              ))}
            </ul>
            {registrado && <p role="status" className="mt-3 rounded-lg bg-sit-pronto-suave px-3 py-2 text-sm font-bold">Registrado. Ligue para a loja para combinar o que fazer.</p>}
            {!dados.podeConcluir && (
              <p className="mt-3 text-sm font-bold">{dados.cobrar ? "Depois de receber e entregar, avise a loja: ela registra o pagamento e encerra o pedido." : "Ao entregar, avise a loja para ela encerrar o pedido."}</p>
            )}
            {dados.podeConcluir && (
              <>
                <button type="button" onClick={() => setProblema((v) => !v)} aria-expanded={problema} className="mt-2 min-h-11 w-full text-sm font-bold underline">
                  Tive um problema
                </button>
                {problema && (
                  <div className="grid grid-cols-2 gap-2">
                    {aviso && <p role="alert" className="col-span-2 rounded-lg bg-sit-erro-suave px-3 py-2 text-sm font-bold text-sit-erro">{aviso}</p>}
                    {Object.entries(OCORRENCIAS).map(([motivo, rotulo]) => (
                      <Button
                        key={motivo}
                        type="button"
                        variant="outline"
                        disabled={ocupado}
                        onClick={async () => {
                          if (await enviarAcao("ocorrencia", { motivo })) {
                            setProblema(false);
                            setRegistrado(true);
                          }
                        }}
                        className="h-auto min-h-12 whitespace-normal rounded-xl py-2"
                      >
                        {rotulo}
                      </Button>
                    ))}
                  </div>
                )}
              </>
            )}
            {ligado && (
              <button
                type="button"
                onClick={() => {
                  setLigado(false);
                  setEstado("parado");
                }}
                className="mt-1 min-h-11 w-full text-sm text-admin-muted-foreground underline"
              >
                Parar de compartilhar
              </button>
            )}
          </div>
          <p className="mt-3 text-center text-xs text-admin-muted-foreground">
            Sua localização vai para o cliente e a loja só durante esta entrega. Deixe a página aberta e a tela ligada. Não mexa no celular dirigindo.
          </p>
        </Folha>
      </div>
    </main>
  );
}
