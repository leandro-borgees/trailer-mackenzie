"use client";

// Mapa de pintura das áreas de entrega: cartografia estilo Google Maps/iFood — plana, de cima, só
// ruas/quarteirões (ruas brancas, avenidas em amarelo pálido, parque/água suaves, rótulo de bairro
// grande); sem prédio 3D nem inclinação, pra ficar mais funcional/legível (pedido do dono, 31/12).
// Componente "burro": só o mapa + a grade pintada + tooltip; a interface flutuante (busca, pílulas
// de modo, card de zonas, zoom) fica no editor em tela cheia que o usa (EditorAreasEntrega.tsx), que
// comanda este mapa por ref.
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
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

export interface MapaZonasPinturaRef {
  irPara(lat: number, lng: number): void;
  zoomIn(): void;
  zoomOut(): void;
}

/** Estilo próprio em cima do tile vetorial aberto (OpenFreeMap/OpenMapTiles), familiar e funcional
 * tipo Google Maps/iFood: fundo cinza-branco claríssimo, ruas brancas com contorno, avenidas em
 * amarelo pálido, parque e água suaves, quarteirão/prédio em contorno simples (sem 3D), rótulo de
 * bairro grande e de rua pequeno. */
function estiloTeiFood(): maplibregl.StyleSpecification {
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: { base: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
    light: { anchor: "viewport", color: "#ffffff", intensity: 0.25, position: [1.5, 90, 40] },
    layers: [
      { id: "fundo", type: "background", paint: { "background-color": "#F5F5F3" } },
      { id: "parque", type: "fill", source: "base", "source-layer": "landuse", filter: ["in", "class", "park", "forest", "wood", "grass", "cemetery"], paint: { "fill-color": "#CDEAC0", "fill-opacity": 0.85 } },
      { id: "agua", type: "fill", source: "base", "source-layer": "water", paint: { "fill-color": "#AADAFF" } },
      {
        id: "ruas-contorno",
        type: "line",
        source: "base",
        "source-layer": "transportation",
        filter: ["in", "class", "minor", "service", "track", "primary", "secondary", "tertiary", "trunk", "motorway"],
        paint: { "line-color": "#D9D7D1", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.4, 16, 7] },
        minzoom: 11,
      },
      {
        id: "ruas-secundarias",
        type: "line",
        source: "base",
        "source-layer": "transportation",
        filter: ["in", "class", "minor", "service", "track"],
        paint: { "line-color": "#FFFFFF", "line-width": 1 },
        minzoom: 13,
      },
      {
        id: "ruas-principais",
        type: "line",
        source: "base",
        "source-layer": "transportation",
        filter: ["in", "class", "primary", "secondary", "tertiary", "trunk", "motorway"],
        paint: { "line-color": "#FCD980", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1, 16, 5] },
      },
      {
        id: "predios",
        type: "fill",
        source: "base",
        "source-layer": "building",
        minzoom: 15,
        paint: { "fill-color": "#E8E5DF", "fill-outline-color": "#D9D3C6" },
      },
      {
        id: "rotulo-rua",
        type: "symbol",
        source: "base",
        "source-layer": "transportation_name",
        minzoom: 15,
        layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-size": 11, "text-font": ["Noto Sans Regular"] },
        paint: { "text-color": "#6B7280", "text-halo-color": "#ffffff", "text-halo-width": 1.2 },
      },
      {
        id: "rotulo-bairro",
        type: "symbol",
        source: "base",
        "source-layer": "place",
        filter: ["in", "class", "suburb", "neighbourhood", "quarter", "village", "town", "city"],
        layout: { "text-field": ["get", "name"], "text-size": ["interpolate", ["linear"], ["zoom"], 11, 12, 15, 20], "text-font": ["Noto Sans Bold"] },
        paint: { "text-color": "#5F6368", "text-halo-color": "#ffffff", "text-halo-width": 1.8 },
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

export const MapaZonasPintura = forwardRef<
  MapaZonasPinturaRef,
  {
    origem: { lat: number; lng: number } | null;
    zonas: ZonaMapa[];
    /** índice da zona que recebe a tinta ao pintar; null se nenhuma selecionada */
    zonaAtivaIdx: number | null;
    modo: ModoMapa;
    pincel: TamanhoPincel;
    /** célula pintada/apagada: devolve a lista inteira de células da zona ativa depois da mudança */
    onPintar: (celulasNovas: string[]) => void;
    /** avisa o editor se o WebGL funciona neste aparelho (sem WebGL, cai num fundo liso sem tiles) */
    onEstado?: (estado: { suportado: boolean }) => void;
  }
>(function MapaZonasPintura({ origem, zonas, zonaAtivaIdx, modo, pincel, onPintar, onEstado }, ref) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapLibreMap | null>(null);
  const pintando = useRef(false);
  const [tooltip, setTooltip] = useState<{ x: number; y: number; nome: string; taxa: number; tempo?: string } | null>(null);
  const [suportado, setSuportado] = useState(true);
  const estado = useRef({ zonas, zonaAtivaIdx, modo, pincel, origem });
  useEffect(() => {
    estado.current = { zonas, zonaAtivaIdx, modo, pincel, origem };
  });
  // onPintar/onEstado são fechados pelo efeito de montagem (que roda só 1x); sem a ref, a pintura
  // chamaria sempre a versão da 1ª renderização (zonaAtivaIdx ainda null, antes de haver zona) e não
  // faria nada — mesmo bug de closure do "estado" acima, só que pra callback.
  const onPintarRef = useRef(onPintar);
  useEffect(() => {
    onPintarRef.current = onPintar;
  });

  useImperativeHandle(ref, () => ({
    irPara(lat: number, lng: number) {
      mapa.current?.flyTo({ center: [lng, lat], zoom: 16, duration: 700 });
    },
    zoomIn() {
      mapa.current?.zoomIn({ duration: 250 });
    },
    zoomOut() {
      mapa.current?.zoomOut({ duration: 250 });
    },
  }));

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
    setSuportado(!semWebgl);
    onEstado?.({ suportado: !semWebgl });

    const centro = origem ?? { lat: -15.8, lng: -47.9 };
    const m = new maplibregl.Map({
      container: caixa.current,
      style: semWebgl ? { version: 8, sources: {}, layers: [{ id: "fundo", type: "background", paint: { "background-color": "#F5F5F3" } }] } : estiloTeiFood(),
      center: [centro.lng, centro.lat],
      zoom: origem ? 16 : 4,
      pitch: 0,
      bearing: 0,
      attributionControl: false,
      dragRotate: false,
      touchPitch: false,
      pitchWithRotate: false,
    });
    m.addControl(new maplibregl.AttributionControl({ compact: true }));
    mapa.current = m;

    m.on("load", () => {
      if (origem) {
        // chegada suave na loja: entra de longe e "pousa" no zoom de bairro, como o Google abrindo um local
        m.flyTo({ center: [origem.lng, origem.lat], zoom: 16, duration: 1000 });
      }
      const marcador = origem
        ? new maplibregl.Marker({ color: "#2B1A12" })
            .setLngLat([origem.lng, origem.lat])
            .setPopup(new maplibregl.Popup({ closeButton: false, offset: 18 }).setText("Sua loja"))
            .addTo(m)
        : null;
      marcador?.togglePopup();

      m.addSource("grade-pintada", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({
        id: "grade-fill",
        type: "fill",
        source: "grade-pintada",
        paint: { "fill-color": ["get", "cor"], "fill-opacity": 0.45 },
      });
      m.addLayer({
        id: "grade-linha",
        type: "line",
        source: "grade-pintada",
        paint: { "line-color": ["get", "cor"], "line-width": 1.5, "line-opacity": 0.85 },
      });
      m.addSource("pincel-preview", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({ id: "pincel-fill", type: "fill", source: "pincel-preview", paint: { "fill-color": "#2B1A12", "fill-opacity": 0.1 } });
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
      onPintarRef.current(Array.from(atuais));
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

  useEffect(() => {
    mapa.current?.dragPan[modo === "mover" ? "enable" : "disable"]();
  }, [modo]);

  return (
    <div className="relative size-full">
      <div ref={caixa} className="size-full" role="region" aria-label="Mapa das áreas de entrega" />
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
        <p className="absolute inset-x-2 bottom-20 z-20 rounded-lg bg-white/95 p-2 text-center text-xs text-gray-600 shadow">
          Este aparelho não mostra o mapa em 3D; a pintura continua funcionando normalmente.
        </p>
      )}
    </div>
  );
});
