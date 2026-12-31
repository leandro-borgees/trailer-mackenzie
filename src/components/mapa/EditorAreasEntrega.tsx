"use client";

// Editor de áreas de entrega em TELA CHEIA, visual tipo Google Maps: mapa ocupando a tela inteira,
// com busca/pílulas/card de zonas flutuando por cima (sem sidebar, sem formulário em volta). Abre
// centralizado na loja; some ao Salvar/Descartar, devolvendo (ou não) a lista de zonas pro chamador.
import { useEffect, useMemo, useRef, useState } from "react";
import { Box, Building2, Compass, Eraser, Hand, Layers, Loader2, MapPin, Minus, MoreVertical, Paintbrush, PaintBucket, Plus, Redo2, Route, Search, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Switch } from "@/components/ui/shadcn/switch";
import { ConfirmarExclusao } from "@/components/admin/teifood/confirmar-exclusao";
import {
  CORES_ZONA,
  MapaZonasPintura,
  type EstiloMapa,
  type MapaZonasPinturaRef,
  type ModoMapa,
  type TamanhoPincel,
} from "@/components/mapa/MapaZonasPintura";
import { celulaDoPonto, chaveCelula, limitesCelula, TAMANHO_CELULA_M } from "@/lib/entrega/zonas";

export interface ZonaEdicao {
  nome: string;
  taxa: string;
  minimo?: string;
  tempoMin?: string;
  celulas: string[];
  ativa: boolean;
}

interface ResultadoBusca {
  lat: number;
  lng: number;
  nome: string;
  tipo: "municipio" | "bairro" | "rua" | "ponto";
  bbox?: [[number, number], [number, number]];
  /** contorno do município, [lng,lat] — só quando tipo === "municipio" e o Nominatim devolveu o polígono */
  limite?: [number, number][];
}

const paraNumero = (s: string) => Number(s.replace(",", "."));
const CINZA_SEM_ZONA = "#9CA3AF";
/** acima disso, nem tenta pintar o município inteiro (evita travar testando dezenas de milhares de
 * células) — pedir pra pintar por partes com o pincel/raio nesse caso. */
const MAX_CELULAS_MUNICIPIO = 400_000;

/** ray casting: o ponto (lng,lat) está dentro do anel (lng,lat)[]? */
function pontoDentroDoAnel(lng: number, lat: number, anel: [number, number][]): boolean {
  let dentro = false;
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [xi, yi] = anel[i];
    const [xj, yj] = anel[j];
    const intersecta = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersecta) dentro = !dentro;
  }
  return dentro;
}

function distanciaKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (g: number) => (g * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function EditorAreasEntrega({
  origem,
  zonasIniciais,
  onSalvar,
  onFechar,
}: {
  /** null quando a loja ainda não tem endereço geocodificado — o editor não abre o mapa nesse caso
   * (sem âncora, a grade e a pintura não funcionam: ver bloqueio logo abaixo). */
  origem: { lat: number; lng: number } | null;
  zonasIniciais: ZonaEdicao[];
  onSalvar: (zonas: ZonaEdicao[]) => void;
  onFechar: () => void;
}) {
  const [zonas, setZonas] = useState<ZonaEdicao[]>(zonasIniciais);
  const [zonaAtivaIdx, setZonaAtivaIdx] = useState<number | null>(zonasIniciais.length > 0 ? 0 : null);
  const [modo, setModo] = useState<ModoMapa>("pintar");
  const [pincel, setPincel] = useState<TamanhoPincel>("m");
  const [desfazerPilha, setDesfazerPilha] = useState<{ idx: number; celulas: string[] }[]>([]);
  const [refazerPilha, setRefazerPilha] = useState<{ idx: number; celulas: string[] }[]>([]);
  const [menuAberto, setMenuAberto] = useState(false);
  const [confirmarFechar, setConfirmarFechar] = useState(false);
  const [estadoMapa, setEstadoMapa] = useState({ suportado: true, pitch3d: false, estilo: "ruas" as EstiloMapa });
  const [limiteMunicipio, setLimiteMunicipio] = useState<{ nome: string; anel: [number, number][] } | null>(null);
  const mapaRef = useRef<MapaZonasPinturaRef>(null);
  const tracoEmAndamentoRef = useRef<{ idx: number; celulas: string[] } | null>(null);

  const temAlteracao = useMemo(() => JSON.stringify(zonas) !== JSON.stringify(zonasIniciais), [zonas, zonasIniciais]);

  function pedirFechar() {
    if (temAlteracao) setConfirmarFechar(true);
    else onFechar();
  }

  // Esc fecha (pedindo confirmação se houver alteração); trava a rolagem do body enquanto a tela
  // cheia está aberta
  useEffect(() => {
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !confirmarFechar) pedirFechar();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = antes;
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmarFechar, temAlteracao]);

  const setZona = (i: number, parcial: Partial<ZonaEdicao>) => setZonas((z) => z.map((x, j) => (j === i ? { ...x, ...parcial } : x)));

  function novaZona() {
    const i = zonas.length;
    setZonas((z) => [...z, { nome: `Área ${i + 1}`, taxa: "", celulas: [], ativa: true }]);
    setZonaAtivaIdx(i);
    setModo("pintar");
  }

  /** empilha o estado ANTERIOR de uma zona antes de uma mudança instantânea (raio/limpar), pro desfazer. */
  function empilhar(idx: number, celulasAntes: string[]) {
    setDesfazerPilha((p) => [...p, { idx, celulas: celulasAntes }].slice(-50));
    setRefazerPilha([]);
  }

  function pintarRaio(raioKm: number) {
    if (zonaAtivaIdx == null) return;
    const passos = Math.ceil((raioKm * 1000) / TAMANHO_CELULA_M) + 1;
    const novas = new Set(zonas[zonaAtivaIdx].celulas);
    for (let dl = -passos; dl <= passos; dl++) {
      for (let dc = -passos; dc <= passos; dc++) {
        if (Math.hypot(dl, dc) * TAMANHO_CELULA_M <= raioKm * 1000) novas.add(`${dl},${dc}`);
      }
    }
    empilhar(zonaAtivaIdx, zonas[zonaAtivaIdx].celulas);
    setZona(zonaAtivaIdx, { celulas: Array.from(novas) });
    setMenuAberto(false);
  }

  function limparTudo() {
    if (zonaAtivaIdx == null) return;
    empilhar(zonaAtivaIdx, zonas[zonaAtivaIdx].celulas);
    setZona(zonaAtivaIdx, { celulas: [] });
    setMenuAberto(false);
  }

  /** preenche as células dentro do contorno do município buscado, pro lojista só ajustar as bordas
   * apagando depois — pedido explícito do dono, igual ao "pintar o bairro inteiro" do editor do iFood. */
  function pintarMunicipioInteiro() {
    if (zonaAtivaIdx == null || !limiteMunicipio) return;
    const anel = limiteMunicipio.anel;
    const lats = anel.map((p) => p[1]);
    const lngs = anel.map((p) => p[0]);
    const [linhaMin, colMin] = celulaDoPonto(origem!.lat, origem!.lng, Math.min(...lats), Math.min(...lngs));
    const [linhaMax, colMax] = celulaDoPonto(origem!.lat, origem!.lng, Math.max(...lats), Math.max(...lngs));
    if ((linhaMax - linhaMin + 1) * (colMax - colMin + 1) > MAX_CELULAS_MUNICIPIO) {
      alert("Esse município é grande demais pra pintar de uma vez. Pinte por partes com o pincel ou o raio.");
      return;
    }
    const novas = new Set(zonas[zonaAtivaIdx].celulas);
    for (let l = linhaMin; l <= linhaMax; l++) {
      for (let c = colMin; c <= colMax; c++) {
        const chave = chaveCelula(l, c);
        const { lat0, lng0, lat1, lng1 } = limitesCelula(origem!.lat, origem!.lng, chave);
        if (pontoDentroDoAnel((lng0 + lng1) / 2, (lat0 + lat1) / 2, anel)) novas.add(chave);
      }
    }
    empilhar(zonaAtivaIdx, zonas[zonaAtivaIdx].celulas);
    setZona(zonaAtivaIdx, { celulas: Array.from(novas) });
    setMenuAberto(false);
  }

  function desfazer() {
    if (desfazerPilha.length === 0) return;
    const ultimo = desfazerPilha[desfazerPilha.length - 1];
    setRefazerPilha((r) => [...r, { idx: ultimo.idx, celulas: zonas[ultimo.idx]?.celulas ?? [] }].slice(-50));
    setZona(ultimo.idx, { celulas: ultimo.celulas });
    setDesfazerPilha((p) => p.slice(0, -1));
  }

  function refazer() {
    if (refazerPilha.length === 0) return;
    const ultimo = refazerPilha[refazerPilha.length - 1];
    setDesfazerPilha((p) => [...p, { idx: ultimo.idx, celulas: zonas[ultimo.idx]?.celulas ?? [] }].slice(-50));
    setZona(ultimo.idx, { celulas: ultimo.celulas });
    setRefazerPilha((p) => p.slice(0, -1));
  }

  // 1 traço de pincel (do mousedown ao soltar) vira 1 nível de desfazer, não 1 célula por célula
  function aoPintar(celulasNovas: string[]) {
    if (zonaAtivaIdx == null) return;
    if (!tracoEmAndamentoRef.current) tracoEmAndamentoRef.current = { idx: zonaAtivaIdx, celulas: zonas[zonaAtivaIdx].celulas };
    setZona(zonaAtivaIdx, { celulas: celulasNovas });
  }
  function aoFimTraco() {
    const t = tracoEmAndamentoRef.current;
    if (!t) return;
    tracoEmAndamentoRef.current = null;
    setDesfazerPilha((p) => [...p, t].slice(-50));
    setRefazerPilha([]);
  }

  const totalCelulas = zonas.reduce((s, z) => s + z.celulas.length, 0);
  const zonaAtiva = zonaAtivaIdx != null ? zonas[zonaAtivaIdx] : null;
  const corAtiva = zonaAtivaIdx != null ? CORES_ZONA[zonaAtivaIdx % CORES_ZONA.length] : CINZA_SEM_ZONA;

  function aoAcharLugar(r: ResultadoBusca) {
    if (r.tipo === "municipio" && r.bbox) mapaRef.current?.enquadrar(r.bbox[0], r.bbox[1]);
    else mapaRef.current?.irPara(r.lat, r.lng, r.tipo === "bairro" ? 15 : 17);
    if (r.tipo === "municipio" && r.limite) {
      setLimiteMunicipio({ nome: r.nome, anel: r.limite });
      mapaRef.current?.desenharLimite(r.limite);
    } else {
      setLimiteMunicipio(null);
      mapaRef.current?.desenharLimite(null);
    }
  }

  // bloqueante: sem a loja geocodificada não há âncora pra grade (o mapa cairia no país inteiro e a
  // pintura não registraria nada, em silêncio) — pedir pra confirmar o endereço antes, nunca abrir
  // um mapa quebrado.
  if (!origem) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-5 text-center shadow-xl">
          <p className="text-lg font-extrabold text-gray-900">Confirme o endereço da loja primeiro</p>
          <p className="text-sm text-gray-600">
            O mapa precisa saber onde fica a loja pra abrir já no lugar certo e deixar você pintar. Salve o endereço (com CEP) na aba Loja e
            depois salve a entrega aqui uma vez — o mapa libera assim que a localização for encontrada.
          </p>
          <Button type="button" className="w-full" onClick={onFechar}>
            Entendi
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-[#F5F5F3]">
      <MapaZonasPintura
        ref={mapaRef}
        origem={origem}
        zonas={zonas.map((z) => ({ ...z, taxa: paraNumero(z.taxa) || 0 }))}
        zonaAtivaIdx={zonaAtivaIdx}
        modo={modo}
        pincel={pincel}
        onPintar={aoPintar}
        onFimTraco={aoFimTraco}
        corPincel={corAtiva}
        onEstado={setEstadoMapa}
      />

      {/* busca, topo-esquerda */}
      <div className="absolute left-3 right-3 top-3 z-20 flex items-center gap-2 sm:left-4 sm:right-auto sm:top-4 sm:w-[360px]">
        <BuscaEndereco origem={origem} onAchar={aoAcharLugar} />
        <button
          type="button"
          aria-label="Fechar editor"
          onClick={pedirFechar}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-gray-700 shadow-md sm:hidden"
        >
          <X className="size-5" />
        </button>
      </div>

      {/* fechar, topo-direita (desktop) */}
      <button
        type="button"
        aria-label="Fechar editor"
        onClick={pedirFechar}
        className="absolute right-4 top-4 z-10 hidden size-10 items-center justify-center rounded-full bg-white text-gray-700 shadow-md sm:flex"
      >
        <X className="size-5" />
      </button>

      {/* pílula de modo + desfazer/refazer, topo-centro */}
      <div className="absolute left-1/2 top-16 z-10 flex -translate-x-1/2 items-center gap-1.5 sm:top-4">
        <div className="flex items-center gap-1 rounded-full bg-white p-1 shadow-md">
          <PilulaBotao ativo={modo === "pintar"} onClick={() => setModo("pintar")} destaque>
            <Paintbrush className="size-4" /> Pintar área
          </PilulaBotao>
          <PilulaBotao ativo={modo === "apagar"} onClick={() => setModo("apagar")}>
            <Eraser className="size-4" /> Apagar
          </PilulaBotao>
          <PilulaBotao ativo={modo === "mover"} onClick={() => setModo("mover")}>
            <Hand className="size-4" /> Mover
          </PilulaBotao>
        </div>
        <div className="flex items-center gap-1 rounded-full bg-white p-1 shadow-md">
          <button
            type="button"
            aria-label="Desfazer"
            title="Desfazer"
            onClick={desfazer}
            disabled={desfazerPilha.length === 0}
            className="flex size-8 items-center justify-center rounded-full text-gray-700 disabled:opacity-30"
          >
            <Undo2 className="size-4" />
          </button>
          <button
            type="button"
            aria-label="Refazer"
            title="Refazer"
            onClick={refazer}
            disabled={refazerPilha.length === 0}
            className="flex size-8 items-center justify-center rounded-full text-gray-700 disabled:opacity-30"
          >
            <Redo2 className="size-4" />
          </button>
        </div>
      </div>

      {/* card "Suas zonas", esquerda (desktop) / folha inferior (mobile) */}
      <div className="absolute bottom-20 left-3 right-16 z-10 max-h-[42vh] overflow-y-auto rounded-2xl bg-white p-3 shadow-lg sm:bottom-auto sm:left-4 sm:right-auto sm:top-20 sm:max-h-[calc(100vh-11rem)] sm:w-[280px]">
        <p className="mb-2 text-sm font-bold text-gray-800">Suas zonas</p>
        <ul className="space-y-1">
          {zonas.map((z, i) => (
            <li key={i}>
              <button
                type="button"
                onClick={() => setZonaAtivaIdx(i)}
                className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm ${zonaAtivaIdx === i ? "bg-gray-100" : ""}`}
              >
                <span className="size-3 shrink-0 rounded-full" style={{ background: CORES_ZONA[i % CORES_ZONA.length], opacity: z.ativa ? 1 : 0.4 }} />
                <span className="flex-1 truncate font-semibold text-gray-800">{z.nome || `Área ${i + 1}`}</span>
                <span className="shrink-0 text-xs text-gray-500">{z.taxa.trim() ? `R$ ${z.taxa}` : "—"}</span>
                <span className="shrink-0 text-gray-400">›</span>
              </button>
            </li>
          ))}
        </ul>
        <Button type="button" variant="outline" size="sm" className="mt-2 w-full" onClick={novaZona}>
          <Plus /> Nova área
        </Button>

        <div className="mt-3 border-t border-gray-200 pt-3">
          <p className="mb-1.5 text-xs font-semibold text-gray-500">Tamanho do pincel</p>
          <div className="flex gap-1">
            {(["p", "m", "g"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setPincel(t)}
                className={`min-h-9 flex-1 rounded-lg border text-xs font-semibold ${pincel === t ? "border-[#F2A007] bg-[#FFF3DA] text-[#5F4200]" : "border-gray-200 text-gray-600"}`}
              >
                {t === "p" ? "Pequeno" : t === "m" ? "Médio" : "Grande"}
              </button>
            ))}
          </div>
        </div>

        <div className="relative mt-2">
          <button
            type="button"
            onClick={() => setMenuAberto((v) => !v)}
            className="flex min-h-9 w-full items-center justify-center gap-1 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-50"
          >
            <MoreVertical className="size-4" /> Mais opções
          </button>
          {menuAberto && (
            <div className="absolute bottom-full left-0 right-0 z-20 mb-1 rounded-xl border border-gray-200 bg-white p-2 shadow-lg">
              <p className="px-1 pb-1 text-xs font-semibold text-gray-500">Pintar raio</p>
              <div className="mb-2 flex gap-1">
                {[2, 3.5, 5].map((km) => (
                  <button key={km} type="button" onClick={() => pintarRaio(km)} className="min-h-9 flex-1 rounded-lg border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50">
                    {String(km).replace(".", ",")} km
                  </button>
                ))}
              </div>
              {limiteMunicipio && (
                <button
                  type="button"
                  onClick={pintarMunicipioInteiro}
                  className="mb-2 flex min-h-9 w-full items-center gap-1.5 rounded-lg border border-gray-200 px-2 text-left text-xs font-semibold text-gray-700 hover:bg-gray-50"
                >
                  <PaintBucket className="size-4 shrink-0" /> Pintar {limiteMunicipio.nome.split(",")[0]} inteiro
                </button>
              )}
              <button type="button" onClick={limparTudo} className="min-h-9 w-full rounded-lg text-left text-sm font-semibold text-red-600">
                Limpar tudo desta área
              </button>
            </div>
          )}
        </div>
        {limiteMunicipio && (
          <button
            type="button"
            onClick={() => {
              setLimiteMunicipio(null);
              mapaRef.current?.desenharLimite(null);
            }}
            title="Tirar o limite do mapa"
            className="ml-1 flex min-h-9 items-center gap-1 rounded-full border border-dashed border-[#E11D48] bg-white px-2.5 text-xs font-semibold text-[#E11D48]"
          >
            {limiteMunicipio.nome.split(",")[0]} <X className="size-3.5" />
          </button>
        )}

        {zonaAtiva && (
          <div className="mt-3 space-y-2 border-t border-gray-200 pt-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-gray-500">Nome da área</span>
              <Input value={zonaAtiva.nome} onChange={(e) => setZona(zonaAtivaIdx!, { nome: e.target.value })} placeholder="Ex.: Vila Godinho" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-gray-500">Taxa (R$)</span>
                <Input inputMode="decimal" value={zonaAtiva.taxa} onChange={(e) => setZona(zonaAtivaIdx!, { taxa: e.target.value })} />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-gray-500">Tempo (min)</span>
                <Input inputMode="numeric" value={zonaAtiva.tempoMin ?? ""} onChange={(e) => setZona(zonaAtivaIdx!, { tempoMin: e.target.value })} placeholder="Ex.: 45" />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-gray-500">Pedido mínimo (opcional)</span>
              <Input inputMode="decimal" value={zonaAtiva.minimo ?? ""} onChange={(e) => setZona(zonaAtivaIdx!, { minimo: e.target.value })} placeholder="Geral da loja" />
            </label>
            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 text-sm">
                <Switch aria-label="Área ativa" checked={zonaAtiva.ativa} onCheckedChange={(v) => setZona(zonaAtivaIdx!, { ativa: v })} />
                {zonaAtiva.ativa ? "Ativa" : "Desativada"}
              </label>
              <button
                type="button"
                className="text-xs font-semibold text-red-600"
                onClick={() => {
                  setZonas((l) => l.filter((_, j) => j !== zonaAtivaIdx));
                  setZonaAtivaIdx(null);
                }}
              >
                Excluir área
              </button>
            </div>
          </div>
        )}

        <p className="mt-3 border-t border-gray-200 pt-2 text-xs font-semibold text-gray-400">
          {zonas.length} área{zonas.length === 1 ? "" : "s"} · {totalCelulas} célula{totalCelulas === 1 ? "" : "s"}
        </p>
      </div>

      {/* controles do canto, flutuantes inferior-direito (estilo Google): localização, Satélite, bússola, 3D e zoom */}
      {estadoMapa.suportado && (
        <div className="absolute bottom-20 right-3 z-10 flex flex-col gap-2 sm:bottom-24 sm:right-4">
          <button
            type="button"
            aria-label="Voltar pra loja"
            title="Voltar pra loja"
            onClick={() => mapaRef.current?.voltarParaLoja()}
            className="flex size-10 items-center justify-center rounded-full bg-white text-gray-700 shadow-md"
          >
            <MapPin className="size-5" />
          </button>
          <button
            type="button"
            aria-label={estadoMapa.estilo === "ruas" ? "Ver satélite" : "Ver mapa"}
            title={estadoMapa.estilo === "ruas" ? "Ver satélite" : "Ver mapa"}
            onClick={() => mapaRef.current?.alternarEstilo()}
            className="flex size-10 items-center justify-center rounded-full bg-white text-gray-700 shadow-md"
          >
            <Layers className="size-5" />
          </button>
          {estadoMapa.pitch3d && (
            <button
              type="button"
              aria-label="Virar pro norte"
              title="Virar pro norte"
              onClick={() => mapaRef.current?.resetarNorte()}
              className="flex size-10 items-center justify-center rounded-full bg-white text-gray-700 shadow-md"
            >
              <Compass className="size-5" />
            </button>
          )}
          <button
            type="button"
            aria-label={estadoMapa.pitch3d ? "Ver em 2D" : "Ver em 3D"}
            title={estadoMapa.pitch3d ? "Ver em 2D" : "Ver em 3D"}
            onClick={() => mapaRef.current?.alternar3d()}
            className={`flex size-10 items-center justify-center rounded-full shadow-md ${estadoMapa.pitch3d ? "bg-gray-900 text-white" : "bg-white text-gray-700"}`}
          >
            <Box className="size-5" />
          </button>
          <div className="flex flex-col overflow-hidden rounded-full bg-white shadow-md">
            <button type="button" aria-label="Aumentar zoom" onClick={() => mapaRef.current?.zoomIn()} className="flex size-10 items-center justify-center text-gray-700">
              <Plus className="size-5" />
            </button>
            <div className="h-px bg-gray-200" />
            <button type="button" aria-label="Diminuir zoom" onClick={() => mapaRef.current?.zoomOut()} className="flex size-10 items-center justify-center text-gray-700">
              <Minus className="size-5" />
            </button>
          </div>
        </div>
      )}

      {/* Descartar/Salvar, pílula inferior-centro */}
      <div className="absolute inset-x-3 bottom-3 z-10 flex items-center justify-center gap-2 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2">
        <div className="flex items-center gap-2 rounded-full bg-white p-1.5 shadow-lg">
          <Button type="button" variant="ghost" className="rounded-full" onClick={pedirFechar}>
            Descartar
          </Button>
          <Button type="button" variant="aceitar" className="rounded-full" onClick={() => onSalvar(zonas)}>
            Salvar áreas
          </Button>
        </div>
      </div>

      <ConfirmarExclusao
        aberto={confirmarFechar}
        titulo="Sair sem salvar as áreas?"
        descricao="O que você pintou ou mudou nesta sessão vai se perder."
        rotulo="Sair sem salvar"
        onCancelar={() => setConfirmarFechar(false)}
        onConfirmar={() => {
          setConfirmarFechar(false);
          onFechar();
        }}
      />
    </div>
  );
}

function PilulaBotao({ ativo, destaque, onClick, children }: { ativo: boolean; destaque?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm font-bold transition-colors ${
        ativo ? (destaque ? "bg-[#F2A007] text-[#3A2900]" : "bg-gray-900 text-white") : "text-gray-600 hover:bg-gray-50"
      }`}
    >
      {children}
    </button>
  );
}

const ICONE_TIPO: Record<ResultadoBusca["tipo"], typeof MapPin> = { municipio: Building2, bairro: MapPin, rua: Route, ponto: MapPin };
const ROTULO_TIPO: Record<ResultadoBusca["tipo"], string> = { municipio: "Município", bairro: "Bairro", rua: "Rua", ponto: "Lugar" };

/** Caixa de busca por endereço, com sugestão ao digitar (autocomplete, ícone por tipo e distância da
 * loja), só pra centralizar o mapa (não adiciona célula nem salva nada). Enter escolhe a 1ª sugestão;
 * achar um município enquadra a cidade inteira (bbox), em vez de só centralizar num ponto. */
function BuscaEndereco({ origem, onAchar }: { origem: { lat: number; lng: number }; onAchar: (r: ResultadoBusca) => void }) {
  const [texto, setTexto] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [sugestoes, setSugestoes] = useState<ResultadoBusca[]>([]);
  const [aberto, setAberto] = useState(false);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function buscarAgora(q: string): Promise<ResultadoBusca[]> {
    const r = await fetch(`/api/entrega/buscar-endereco?q=${encodeURIComponent(q)}&lat=${origem.lat}&lng=${origem.lng}`);
    const j = (await r.json()) as { resultados: ResultadoBusca[] };
    return j.resultados;
  }

  function escolher(s: ResultadoBusca) {
    setTexto(s.nome);
    setSugestoes([]);
    setAberto(false);
    setErro(null);
    onAchar(s);
  }

  function aoDigitar(v: string) {
    setTexto(v);
    setErro(null);
    if (debounce.current) clearTimeout(debounce.current);
    if (v.trim().length < 3) {
      setSugestoes([]);
      return;
    }
    debounce.current = setTimeout(async () => {
      setBuscando(true);
      try {
        setSugestoes(await buscarAgora(v.trim()));
        setAberto(true);
      } catch {
        // silencioso: o Enter ainda tenta de novo e mostra erro se falhar
      } finally {
        setBuscando(false);
      }
    }, 300);
  }

  async function aoEnter() {
    if (texto.trim().length < 3) return;
    if (sugestoes[0]) {
      escolher(sugestoes[0]);
      return;
    }
    setBuscando(true);
    setErro(null);
    try {
      const lista = await buscarAgora(texto.trim());
      if (lista[0]) escolher(lista[0]);
      else setErro("Nenhum lugar encontrado.");
    } catch {
      setErro("Não deu pra buscar agora.");
    } finally {
      setBuscando(false);
    }
  }

  return (
    <div className="relative flex-1">
      <div className="flex items-center gap-2 rounded-full bg-white px-3 py-1 shadow-md">
        <Search className="size-4 shrink-0 text-gray-500" />
        <Input
          value={texto}
          onChange={(e) => aoDigitar(e.target.value)}
          onFocus={() => sugestoes.length > 0 && setAberto(true)}
          onBlur={() => setTimeout(() => setAberto(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              aoEnter();
            }
          }}
          placeholder="Buscar bairro ou endereço"
          className="h-9 border-0 shadow-none focus-visible:ring-0"
        />
        {buscando && <Loader2 className="size-4 shrink-0 animate-spin text-gray-500" />}
      </div>
      {aberto && sugestoes.length > 0 && (
        <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-xl bg-white p-1 shadow-lg">
          {sugestoes.map((s, i) => {
            const Icone = ICONE_TIPO[s.tipo];
            return (
              <li key={i}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => escolher(s)}
                  className="flex w-full items-start gap-2 rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                >
                  <Icone className="mt-0.5 size-4 shrink-0 text-gray-400" />
                  <span className="flex-1">
                    <span className="block truncate">{s.nome}</span>
                    <span className="text-xs text-gray-400">
                      {ROTULO_TIPO[s.tipo]} · {distanciaKm(origem.lat, origem.lng, s.lat, s.lng).toFixed(1).replace(".", ",")} km da loja
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {erro && <p className="absolute left-3 top-full mt-1 text-xs font-semibold text-red-600">{erro}</p>}
    </div>
  );
}
