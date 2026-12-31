"use client";

// Editor de áreas de entrega: PINTA uma grade de células sobre um mapa 3D (prédios extrudados,
// estilo próprio na paleta TeiFood), igual ao editor do Portal do Parceiro do iFood. Substitui o
// antigo editor de polígono clique a clique (ver histórico em git: MapaZonas.tsx).
import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { Map as MapLibreMap } from "maplibre-gl";

// o Next não serve o worker do maplibre-gl no caminho que a lib calcula sozinha (ele fica dentro de
// node_modules, fora do build); por isso aponta pra uma cópia estática em public/vendor (ver
// scripts/copiar-maplibre-worker.mjs, rodado pelo postinstall) antes de criar o 1º mapa.
let workerConfigurado = false;
function garantirWorkerUrl() {
  if (workerConfigurado) return;
  workerConfigurado = true;
  maplibregl.setWorkerUrl("/vendor/maplibre-gl-worker.mjs");
}
import "maplibre-gl/dist/maplibre-gl.css";
import { Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { celulaDoPonto, chaveCelula, limitesCelula, TAMANHO_CELULA_M } from "@/lib/entrega/zonas";

export const CORES_ZONA = ["#8b5cf6", "#F2A007", "#0f766e", "#c2410c", "#1d4ed8", "#a16207"];

export type ModoMapa = "pintar" | "apagar" | "mover";
export type TamanhoPincel = "p" | "m" | "g";

const RAIO_PINCEL_M: Record<TamanhoPincel, number> = { p: 60, m: 150, g: 300 };

export interface ZonaMapa {
  nome: string;
  taxa: number;
  tempoMin?: string;
  celulas: string[];
  ativa: boolean;
}

/** Estilo próprio em cima do tile vetorial aberto (OpenFreeMap/OpenMapTiles), na paleta TeiFood:
 * fundo creme, prédios extrudados em areia com sombra, água/parque discretos, rótulo de bairro grande. */
function estiloTeiFood(): maplibregl.StyleSpecification {
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: { base: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
    light: { anchor: "viewport", color: "#fff3e0", intensity: 0.4, position: [1.5, 90, 40] },
    layers: [
      { id: "fundo", type: "background", paint: { "background-color": "#FFF8EC" } },
      { id: "parque", type: "fill", source: "base", "source-layer": "landuse", filter: ["in", "class", "park", "forest", "wood", "grass", "cemetery"], paint: { "fill-color": "#DCE9D2", "fill-opacity": 0.8 } },
      { id: "agua", type: "fill", source: "base", "source-layer": "water", paint: { "fill-color": "#AFD4D8" } },
      {
        id: "ruas-secundarias",
        type: "line",
        source: "base",
        "source-layer": "transportation",
        filter: ["in", "class", "minor", "service", "track"],
        paint: { "line-color": "#E9D9BE", "line-width": 1 },
        minzoom: 13,
      },
      {
        id: "ruas-principais",
        type: "line",
        source: "base",
        "source-layer": "transportation",
        filter: ["in", "class", "primary", "secondary", "tertiary", "trunk", "motorway"],
        paint: { "line-color": "#E0C79A", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1, 16, 5] },
      },
      {
        id: "predios-3d",
        type: "fill-extrusion",
        source: "base",
        "source-layer": "building",
        minzoom: 14,
        paint: {
          "fill-extrusion-color": "#EFE0C2",
          "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": 0.92,
        },
      },
      {
        id: "rotulo-bairro",
        type: "symbol",
        source: "base",
        "source-layer": "place",
        filter: ["in", "class", "suburb", "neighbourhood", "quarter", "village", "town", "city"],
        layout: { "text-field": ["get", "name"], "text-size": ["interpolate", ["linear"], ["zoom"], 11, 11, 15, 18], "text-font": ["Noto Sans Bold"] },
        paint: { "text-color": "#2B1A12", "text-halo-color": "#FFF8EC", "text-halo-width": 1.6 },
      },
    ],
  };
}

/** Polígono (GeoJSON) do quadrado de uma célula, pra desenhar a grade pintada. */
function poligonoCelula(latOrigem: number, lngOrigem: number, chave: string): GeoJSON.Feature {
  const { lat0, lng0, lat1, lng1 } = limitesCelula(latOrigem, lngOrigem, chave);
  return {
    type: "Feature",
    properties: { chave },
    geometry: { type: "Polygon", coordinates: [[[lng0, lat0], [lng1, lat0], [lng1, lat1], [lng0, lat1], [lng0, lat0]]] },
  };
}

/** Círculo aproximado (GeoJSON), prévia do pincel seguindo o cursor. */
function circuloPincel(lat: number, lng: number, raioM: number): GeoJSON.Feature {
  const pontos = 28;
  const dLat = raioM / 111_320;
  const dLng = raioM / (111_320 * Math.cos((lat * Math.PI) / 180));
  const coords: [number, number][] = [];
  for (let i = 0; i <= pontos; i++) {
    const a = (i / pontos) * 2 * Math.PI;
    coords.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [coords] } };
}

export function MapaZonasPintura({
  origem,
  zonas,
  zonaAtivaIdx,
  modo,
  pincel,
  onPintar,
}: {
  origem: { lat: number; lng: number } | null;
  zonas: ZonaMapa[];
  /** índice da zona que recebe a tinta ao pintar; null se nenhuma selecionada */
  zonaAtivaIdx: number | null;
  modo: ModoMapa;
  pincel: TamanhoPincel;
  /** célula pintada/apagada: devolve a lista inteira de células da zona ativa depois da mudança */
  onPintar: (celulasNovas: string[]) => void;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapLibreMap | null>(null);
  const pintando = useRef(false);
  const [suportado, setSuportado] = useState(true);
  const [tooltip, setTooltip] = useState<{ x: number; y: number; nome: string; taxa: number; tempo?: string } | null>(null);
  const [pitch3d, setPitch3d] = useState(true);
  const estado = useRef({ zonas, zonaAtivaIdx, modo, pincel, origem });
  useEffect(() => {
    estado.current = { zonas, zonaAtivaIdx, modo, pincel, origem };
  });

  useEffect(() => {
    if (!caixa.current) return;
    garantirWorkerUrl();
    const semWebgl = (() => {
      try {
        const c = document.createElement("canvas");
        return !(c.getContext("webgl2") || c.getContext("webgl"));
      } catch {
        return true;
      }
    })();
    const fraco = typeof navigator !== "undefined" && navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 2;
    const reduzirMovimento = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const ok3d = !semWebgl && !fraco;
    setSuportado(!semWebgl);
    setPitch3d(ok3d);

    const centro = origem ?? { lat: -15.8, lng: -47.9 };
    const m = new maplibregl.Map({
      container: caixa.current,
      style: semWebgl ? { version: 8, sources: {}, layers: [{ id: "fundo", type: "background", paint: { "background-color": "#FFF8EC" } }] } : estiloTeiFood(),
      center: [centro.lng, centro.lat],
      zoom: origem ? 16 : 4,
      pitch: ok3d && !reduzirMovimento ? 55 : 0,
      bearing: ok3d && !reduzirMovimento ? -17 : 0,
      attributionControl: false,
      dragRotate: ok3d,
      touchPitch: ok3d,
    });
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    m.addControl(new maplibregl.AttributionControl({ compact: true }));
    mapa.current = m;

    m.on("load", () => {
      m.addSource("grade-pintada", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({
        id: "grade-fill",
        type: "fill",
        source: "grade-pintada",
        paint: { "fill-color": ["get", "cor"], "fill-opacity": 0.5 },
      });
      m.addLayer({
        id: "grade-linha",
        type: "line",
        source: "grade-pintada",
        paint: { "line-color": ["get", "cor"], "line-width": 1, "line-opacity": 0.7 },
      });
      m.addSource("pincel-preview", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({ id: "pincel-fill", type: "fill", source: "pincel-preview", paint: { "fill-color": "#2B1A12", "fill-opacity": 0.12 } });
      m.addLayer({ id: "pincel-linha", type: "line", source: "pincel-preview", paint: { "line-color": "#2B1A12", "line-width": 1.5, "line-dasharray": [2, 2] } });
      redesenharGrade();
    });

    function redesenharGrade() {
      const { zonas: zs, origem: o } = estado.current;
      if (!o) return;
      const features: GeoJSON.Feature[] = [];
      zs.forEach((z, i) => {
        if (z.ativa === false) return;
        for (const c of z.celulas) features.push({ ...poligonoCelula(o.lat, o.lng, c), properties: { chave: c, cor: CORES_ZONA[i % CORES_ZONA.length] } });
      });
      const src = m.getSource("grade-pintada") as maplibregl.GeoJSONSource | undefined;
      src?.setData({ type: "FeatureCollection", features });
    }

    function celulaDoEvento(e: maplibregl.MapMouseEvent): { linha: number; coluna: number; lat: number; lng: number } | null {
      const { origem: o } = estado.current;
      if (!o) return null;
      const { lat, lng } = e.lngLat;
      const [linha, coluna] = celulaDoPonto(o.lat, o.lng, lat, lng);
      return { linha, coluna, lat, lng };
    }

    function celulasDoPincel(centroLat: number, centroLng: number): string[] {
      const { origem: o, pincel: p } = estado.current;
      if (!o) return [];
      const raio = RAIO_PINCEL_M[p];
      const passos = Math.ceil(raio / TAMANHO_CELULA_M) + 1;
      const [linhaC, colunaC] = celulaDoPonto(o.lat, o.lng, centroLat, centroLng);
      const chaves: string[] = [];
      for (let dl = -passos; dl <= passos; dl++) {
        for (let dc = -passos; dc <= passos; dc++) {
          // distância aproximada do centro da célula ao centro do pincel, em "células"
          if (Math.hypot(dl, dc) * TAMANHO_CELULA_M <= raio + TAMANHO_CELULA_M / 2) chaves.push(chaveCelula(linhaC + dl, colunaC + dc));
        }
      }
      return chaves;
    }

    function aplicarPincel(lat: number, lng: number) {
      const { zonas: zs, zonaAtivaIdx: idx, modo: md } = estado.current;
      if (idx == null || md === "mover") return;
      const alvo = celulasDoPincel(lat, lng);
      const atuais = new Set(zs[idx]?.celulas ?? []);
      if (md === "pintar") for (const c of alvo) atuais.add(c);
      else for (const c of alvo) atuais.delete(c);
      onPintar(Array.from(atuais));
    }

    m.on("mousedown", (e: maplibregl.MapMouseEvent) => {
      if (estado.current.modo === "mover") return;
      pintando.current = true;
      aplicarPincel(e.lngLat.lat, e.lngLat.lng);
    });
    m.on("touchstart", (e: maplibregl.MapTouchEvent) => {
      if (estado.current.modo === "mover") return;
      pintando.current = true;
      aplicarPincel(e.lngLat.lat, e.lngLat.lng);
    });
    const soltar = () => (pintando.current = false);
    m.on("mouseup", soltar);
    m.on("touchend", soltar);
    window.addEventListener("mouseup", soltar);

    m.on("mousemove", (e: maplibregl.MapMouseEvent) => {
      const { modo: md } = estado.current;
      if (md !== "mover") {
        const preview = m.getSource("pincel-preview") as maplibregl.GeoJSONSource | undefined;
        preview?.setData({ type: "FeatureCollection", features: [circuloPincel(e.lngLat.lat, e.lngLat.lng, RAIO_PINCEL_M[estado.current.pincel])] });
        if (pintando.current) aplicarPincel(e.lngLat.lat, e.lngLat.lng);
      }
      const cel = celulaDoEvento(e);
      if (!cel) return;
      const chave = chaveCelula(cel.linha, cel.coluna);
      const dona = estado.current.zonas.find((z) => z.ativa !== false && z.celulas.includes(chave));
      if (dona) setTooltip({ x: e.point.x, y: e.point.y, nome: dona.nome, taxa: dona.taxa, tempo: dona.tempoMin });
      else setTooltip(null);
    });
    m.on("mouseout", () => setTooltip(null));

    const obs = new ResizeObserver(() => m.resize());
    obs.observe(caixa.current);
    (m as unknown as { __redesenharGrade?: () => void }).__redesenharGrade = redesenharGrade;

    return () => {
      obs.disconnect();
      window.removeEventListener("mouseup", soltar);
      m.remove();
      mapa.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // redesenha a grade pintada quando as zonas/celulas mudam (sem recriar o mapa)
  useEffect(() => {
    const m = mapa.current as unknown as { __redesenharGrade?: () => void; getSource?: MapLibreMap["getSource"] } | null;
    if (!m?.getSource) return;
    const src = m.getSource("grade-pintada") as maplibregl.GeoJSONSource | undefined;
    if (!src || !origem) return;
    const features: GeoJSON.Feature[] = [];
    zonas.forEach((z, i) => {
      if (z.ativa === false) return;
      for (const c of z.celulas) features.push({ ...poligonoCelula(origem.lat, origem.lng, c), properties: { chave: c, cor: CORES_ZONA[i % CORES_ZONA.length] } });
    });
    src.setData({ type: "FeatureCollection", features });
  }, [zonas, origem]);

  // recentra se a localização da loja só chegar depois do mapa já aberto
  const centrado = useRef(false);
  useEffect(() => {
    if (origem && !centrado.current && mapa.current) {
      centrado.current = true;
      mapa.current.jumpTo({ center: [origem.lng, origem.lat], zoom: 16 });
    }
  }, [origem]);

  useEffect(() => {
    mapa.current?.dragPan[modo === "mover" ? "enable" : "disable"]();
  }, [modo]);

  function irPara(lat: number, lng: number) {
    mapa.current?.flyTo({ center: [lng, lat], zoom: 16, duration: 600 });
  }

  function alternar3d() {
    const m = mapa.current;
    if (!m) return;
    const novo = !pitch3d;
    setPitch3d(novo);
    m.easeTo({ pitch: novo ? 55 : 0, bearing: novo ? -17 : 0, duration: 400 });
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <BuscaEndereco onAchar={irPara} />
        <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={alternar3d}>
          {pitch3d ? "Ver em 2D" : "Ver em 3D"}
        </Button>
      </div>
      <div className="relative">
        <div ref={caixa} className="h-[420px] w-full overflow-hidden rounded-xl sm:h-[480px]" role="region" aria-label="Mapa das áreas de entrega" />
        {tooltip && (
          <div
            className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-[120%] rounded-lg bg-[#2B1A12] px-2.5 py-1.5 text-xs font-bold text-white shadow-lg"
            style={{ left: tooltip.x, top: tooltip.y }}
          >
            {tooltip.nome} · R$ {tooltip.taxa.toFixed(2).replace(".", ",")}
            {tooltip.tempo ? ` · ${tooltip.tempo} min` : ""}
          </div>
        )}
        {!suportado && (
          <p className="absolute inset-x-2 bottom-2 rounded-lg bg-admin-card/90 p-2 text-center text-xs text-admin-muted-foreground">
            Este aparelho não mostra o mapa em 3D; a pintura continua funcionando normalmente.
          </p>
        )}
      </div>
    </div>
  );
}

/** Caixa de busca por endereço, só pra centralizar o mapa (não adiciona célula nem salva nada). */
function BuscaEndereco({ onAchar }: { onAchar: (lat: number, lng: number) => void }) {
  const [texto, setTexto] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function buscar() {
    if (texto.trim().length < 3) return;
    setBuscando(true);
    setErro(null);
    try {
      const r = await fetch(`/api/entrega/buscar-endereco?q=${encodeURIComponent(texto.trim())}`);
      const j = (await r.json()) as { resultados: { lat: number; lng: number; nome: string }[] };
      const achou = j.resultados[0];
      if (achou) onAchar(achou.lat, achou.lng);
      else setErro("Nenhum lugar encontrado com esse endereço.");
    } catch {
      setErro("Não deu pra buscar agora.");
    } finally {
      setBuscando(false);
    }
  }

  return (
    <div className="flex min-w-48 flex-1 gap-2">
      <Input
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            buscar();
          }
        }}
        placeholder="Buscar endereço ou bairro…"
        className="h-9"
      />
      <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={buscar} disabled={buscando}>
        {buscando ? <Loader2 className="animate-spin" /> : <Search />}
      </Button>
      {erro && <span className="self-center text-xs text-destructive">{erro}</span>}
    </div>
  );
}
