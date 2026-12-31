"use client";

// Mapa de pintura das áreas de entrega: cartografia estilo Google Maps (fundo claríssimo, ruas
// brancas, avenidas em amarelo pálido, água/parque suaves, prédios 3D extrudados no zoom de rua,
// alternância Mapa/Satélite, bússola/3D). Componente "burro": só o mapa + a grade pintada + tooltip;
// a interface flutuante (busca, pílulas de modo, card de zonas) fica no editor em tela cheia que o
// usa (EditorAreasEntrega.tsx), que comanda este mapa por ref.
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
export type EstiloMapa = "ruas" | "satelite";

const RAIO_PINCEL_M: Record<TamanhoPincel, number> = { p: 60, m: 150, g: 300 };

export interface ZonaMapa {
  nome: string;
  taxa: number;
  tempoMin?: string;
  celulas: string[];
  ativa: boolean;
}

export interface MapaZonasPinturaRef {
  irPara(lat: number, lng: number, zoom?: number): void;
  /** enquadra o retângulo (sudoeste, nordeste), pra abranger um bairro/município inteiro */
  enquadrar(sw: [number, number], ne: [number, number]): void;
  /** volta pro centro na loja, no zoom de bairro (botão "localização", como o do Google) */
  voltarParaLoja(): void;
  zoomIn(): void;
  zoomOut(): void;
  /** inclina/achata a câmera (3D ↔ 2D), com animação */
  alternar3d(): void;
  /** gira de volta pro norte (bearing 0), com animação */
  resetarNorte(): void;
  /** troca entre o mapa de ruas e o satélite */
  alternarEstilo(): void;
}

/** Estilo "ruas" em cima do tile vetorial aberto (OpenFreeMap/OpenMapTiles), no padrão Google Maps:
 * fundo cinza-branco claríssimo, ruas brancas com contorno, avenidas em amarelo pálido, parque e água
 * suaves, prédios 3D extrudados no zoom de rua, rótulo de bairro grande e de rua com hierarquia. */
function estiloRuas(): maplibregl.StyleSpecification {
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: { base: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
    light: { anchor: "viewport", color: "#ffffff", intensity: 0.3, position: [1.5, 90, 40] },
    layers: [
      { id: "fundo", type: "background", paint: { "background-color": "#F6F6F6" } },
      {
        id: "verde-base",
        type: "fill",
        source: "base",
        "source-layer": "landcover",
        filter: ["in", "class", "wood", "grass", "forest"],
        paint: { "fill-color": "#D4FCE4", "fill-opacity": 0.8 },
        minzoom: 7,
      },
      {
        id: "parque",
        type: "fill",
        source: "base",
        "source-layer": "landuse",
        filter: ["in", "class", "park", "cemetery"],
        paint: { "fill-color": "#BFE8C8" },
      },
      { id: "agua", type: "fill", source: "base", "source-layer": "water", paint: { "fill-color": "#90DAEE" } },
      {
        id: "ruas-contorno",
        type: "line",
        source: "base",
        "source-layer": "transportation",
        filter: ["in", "class", "minor", "service", "track", "primary", "secondary", "tertiary", "trunk", "motorway"],
        paint: { "line-color": "#CBD6E2", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.4, 16, 8] },
        minzoom: 11,
      },
      {
        id: "ruas-secundarias",
        type: "line",
        source: "base",
        "source-layer": "transportation",
        filter: ["in", "class", "minor", "service", "track"],
        paint: { "line-color": "#FCFCFC", "line-width": ["interpolate", ["linear"], ["zoom"], 13, 1, 17, 4] },
        minzoom: 13,
      },
      {
        id: "ruas-principais",
        type: "line",
        source: "base",
        "source-layer": "transportation",
        filter: ["in", "class", "primary", "secondary", "tertiary", "trunk", "motorway"],
        paint: { "line-color": "#FDFDFD", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.5, 16, 7] },
      },
      {
        id: "predios-3d",
        type: "fill-extrusion",
        source: "base",
        "source-layer": "building",
        minzoom: 16,
        paint: {
          "fill-extrusion-color": "#E8E9ED",
          "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": 0.95,
        },
      },
      {
        id: "rotulo-rua",
        type: "symbol",
        source: "base",
        "source-layer": "transportation_name",
        minzoom: 15,
        layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-size": 11, "text-font": ["Noto Sans Regular"] },
        paint: { "text-color": "#5F6368", "text-halo-color": "#ffffff", "text-halo-width": 1.2 },
      },
      {
        id: "rotulo-rua-principal",
        type: "symbol",
        source: "base",
        "source-layer": "transportation_name",
        filter: ["in", "class", "primary", "secondary", "tertiary", "trunk", "motorway"],
        minzoom: 13,
        layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-size": 13, "text-font": ["Noto Sans Bold"] },
        paint: { "text-color": "#57534E", "text-halo-color": "#ffffff", "text-halo-width": 1.4 },
      },
      {
        id: "rotulo-bairro",
        type: "symbol",
        source: "base",
        "source-layer": "place",
        filter: ["in", "class", "suburb", "neighbourhood", "quarter", "village"],
        minzoom: 13,
        layout: {
          "text-field": ["upcase", ["get", "name"]],
          "text-size": ["interpolate", ["linear"], ["zoom"], 13, 10, 16, 13],
          "text-font": ["Noto Sans Regular"],
          "text-letter-spacing": 0.12,
        },
        paint: { "text-color": "#70757A", "text-halo-color": "#ffffff", "text-halo-width": 1.6 },
      },
      {
        id: "rotulo-municipio",
        type: "symbol",
        source: "base",
        "source-layer": "place",
        filter: ["in", "class", "town", "city"],
        layout: { "text-field": ["get", "name"], "text-size": ["interpolate", ["linear"], ["zoom"], 9, 14, 13, 18], "text-font": ["Noto Sans Bold"] },
        paint: { "text-color": "#3C4043", "text-halo-color": "#ffffff", "text-halo-width": 1.8 },
      },
    ],
  };
}

/** Satélite: imagens aéreas da MapTiler, sem rótulo nenhum — só a foto (chave em
 * NEXT_PUBLIC_MAPTILER_KEY; conta gratuita, até 100 mil carregamentos/mês). Sem a env, cai pro Esri
 * como reserva (sabidamente instável sob uso real — "só 2 tiles carregam" — mas melhor que nada). */
function estiloSatelite(): maplibregl.StyleSpecification {
  const chave = process.env.NEXT_PUBLIC_MAPTILER_KEY;
  const tiles = chave
    ? [`https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=${chave}`]
    : ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"];
  return {
    version: 8,
    sources: {
      sat: {
        type: "raster",
        tiles,
        tileSize: 256,
        attribution: chave ? "© MapTiler © OpenStreetMap contributors" : "Esri, Maxar, Earthstar Geographics",
        maxzoom: 20,
      },
    },
    layers: [{ id: "fundo", type: "background", paint: { "background-color": "#1a1a1a" } }, { id: "sat", type: "raster", source: "sat" }],
  };
}

/** Distância em linha reta (km) entre dois pontos (haversine), pro tooltip ("3,5 km · 35–45 min · R$ 8,99"). */
function distanciaKmEntre(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (g: number) => (g * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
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

/** Anel (GeoJSON) do contorno do pincel, do raio real, seguindo o cursor. */
function anelPincel(lat: number, lng: number, raioM: number): GeoJSON.Feature {
  const pontos = 28;
  const fazerAnel = (r: number) => {
    const dLat = r / 111_320;
    const dLng = r / (111_320 * Math.cos((lat * Math.PI) / 180));
    const coords: [number, number][] = [];
    for (let i = 0; i <= pontos; i++) {
      const a = (i / pontos) * 2 * Math.PI;
      coords.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)]);
    }
    return coords;
  };
  // anel (não círculo cheio): contorno externo + interno em sentido oposto, pra deixar o miolo vazio
  const fora = fazerAnel(raioM);
  const dentro = fazerAnel(Math.max(raioM - 6, raioM * 0.85)).reverse();
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [fora, dentro] } };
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
    /** fim do traço (soltou o mouse/dedo): sinal pro editor fechar um nível de desfazer por traço,
     * em vez de um só pra toda a sessão */
    onFimTraco?: () => void;
    /** cor (hex) da zona ativa, pro contorno do pincel bater com o card/zona — cinza quando nenhuma está selecionada */
    corPincel: string;
    /** avisa o editor do que o aparelho suporta e do estado atual da câmera/estilo */
    onEstado?: (estado: { suportado: boolean; pitch3d: boolean; estilo: EstiloMapa }) => void;
  }
>(function MapaZonasPintura({ origem, zonas, zonaAtivaIdx, modo, pincel, onPintar, onFimTraco, corPincel, onEstado }, ref) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapLibreMap | null>(null);
  const pintando = useRef(false);
  const [tooltip, setTooltip] = useState<{ x: number; y: number; nome: string; taxa: number; tempo?: string; distanciaKm: number } | null>(null);
  const [suportado, setSuportado] = useState(true);
  const semWebglRef = useRef(false);
  const pitch3dRef = useRef(false);
  const estiloRef = useRef<EstiloMapa>("ruas");
  const estado = useRef({ zonas, zonaAtivaIdx, modo, pincel, origem, corPincel });
  useEffect(() => {
    estado.current = { zonas, zonaAtivaIdx, modo, pincel, origem, corPincel };
  });
  useEffect(() => {
    const m = mapa.current;
    if (!m?.getLayer("pincel-fill")) return;
    m.setPaintProperty("pincel-fill", "fill-color", corPincel);
    m.setPaintProperty("pincel-linha", "line-color", corPincel);
  }, [corPincel]);
  // onPintar/onEstado são fechados pelo efeito de montagem (que roda só 1x); sem a ref, a pintura
  // chamaria sempre a versão da 1ª renderização (zonaAtivaIdx ainda null, antes de haver zona) e não
  // faria nada — mesmo bug de closure do "estado" acima, só que pra callback.
  const onPintarRef = useRef(onPintar);
  useEffect(() => {
    onPintarRef.current = onPintar;
  });
  const onFimTracoRef = useRef(onFimTraco);
  useEffect(() => {
    onFimTracoRef.current = onFimTraco;
  });
  const onEstadoRef = useRef(onEstado);
  useEffect(() => {
    onEstadoRef.current = onEstado;
  });

  function avisarEstado() {
    onEstadoRef.current?.({ suportado: !semWebglRef.current, pitch3d: pitch3dRef.current, estilo: estiloRef.current });
  }

  useImperativeHandle(ref, () => ({
    irPara(lat: number, lng: number, zoom = 16) {
      mapa.current?.flyTo({ center: [lng, lat], zoom, duration: 700 });
    },
    enquadrar(sw: [number, number], ne: [number, number]) {
      mapa.current?.fitBounds([sw, ne], { padding: 60, duration: 700 });
    },
    voltarParaLoja() {
      const o = estado.current.origem;
      if (o) mapa.current?.flyTo({ center: [o.lng, o.lat], zoom: 16, duration: 600 });
    },
    zoomIn() {
      mapa.current?.zoomIn({ duration: 250 });
    },
    zoomOut() {
      mapa.current?.zoomOut({ duration: 250 });
    },
    alternar3d() {
      if (!mapa.current || semWebglRef.current) return;
      pitch3dRef.current = !pitch3dRef.current;
      mapa.current.easeTo({ pitch: pitch3dRef.current ? 55 : 0, bearing: pitch3dRef.current ? -17 : 0, duration: 500 });
      avisarEstado();
    },
    resetarNorte() {
      mapa.current?.easeTo({ bearing: 0, duration: 400 });
    },
    alternarEstilo() {
      if (!mapa.current || semWebglRef.current) return;
      estiloRef.current = estiloRef.current === "ruas" ? "satelite" : "ruas";
      mapa.current.setStyle(estiloRef.current === "ruas" ? estiloRuas() : estiloSatelite());
      avisarEstado();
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
    semWebglRef.current = semWebgl;
    setSuportado(!semWebgl);

    const centro = origem ?? { lat: -15.8, lng: -47.9 };
    const m = new maplibregl.Map({
      container: caixa.current,
      style: semWebgl ? { version: 8, sources: {}, layers: [{ id: "fundo", type: "background", paint: { "background-color": "#F8F9FA" } }] } : estiloRuas(),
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
    m.addControl(new maplibregl.ScaleControl({ maxWidth: 100, unit: "metric" }), "bottom-right");
    mapa.current = m;
    avisarEstado();

    let marcador: maplibregl.Marker | null = null;

    function redesenharGrade() {
      const { zonas: zs, origem: o } = estado.current;
      if (!o || !m.getSource("grade-pintada")) return;
      const features: GeoJSON.Feature[] = [];
      zs.forEach((z, i) => {
        if (z.ativa === false) return;
        for (const c of z.celulas) features.push({ ...poligonoCelula(o.lat, o.lng, c), properties: { chave: c, cor: CORES_ZONA[i % CORES_ZONA.length] } });
      });
      const src = m.getSource("grade-pintada") as maplibregl.GeoJSONSource | undefined;
      src?.setData({ type: "FeatureCollection", features });
    }

    // sources/layers de trabalho (grade pintada + prévia do pincel) somem a cada troca de estilo
    // (setStyle substitui tudo); recriamos aqui, chamado tanto no 1º carregamento quanto depois de
    // alternar Mapa/Satélite.
    function montarCamadasDeTrabalho() {
      if (!m.getSource("grade-pintada")) {
        m.addSource("grade-pintada", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        m.addLayer({ id: "grade-fill", type: "fill", source: "grade-pintada", paint: { "fill-color": ["get", "cor"], "fill-opacity": 0.45 } });
        m.addLayer({ id: "grade-linha", type: "line", source: "grade-pintada", paint: { "line-color": ["get", "cor"], "line-width": 1.5, "line-opacity": 0.85 } });
      }
      if (!m.getSource("pincel-preview")) {
        m.addSource("pincel-preview", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        m.addLayer({ id: "pincel-fill", type: "fill", source: "pincel-preview", paint: { "fill-color": estado.current.corPincel, "fill-opacity": 0.12 } });
        m.addLayer({ id: "pincel-linha", type: "line", source: "pincel-preview", paint: { "line-color": estado.current.corPincel, "line-width": 2 } });
      }
      redesenharGrade();
    }

    m.on("load", () => {
      if (origem) {
        // chegada suave na loja: entra de longe e "pousa" no zoom de bairro, como o Google abrindo um local
        m.flyTo({ center: [origem.lng, origem.lat], zoom: 16, duration: 1000 });
      }
      marcador = origem
        ? new maplibregl.Marker({ color: "#2B1A12" })
            .setLngLat([origem.lng, origem.lat])
            .setPopup(new maplibregl.Popup({ closeButton: false, offset: 18 }).setText("Sua loja"))
            .addTo(m)
        : null;
      marcador?.togglePopup();
      montarCamadasDeTrabalho();
    });
    // depois de alternar Mapa/Satélite (setStyle troca tudo: refaz grade/pincel na hora)
    m.on("style.load", () => {
      if (!m.isStyleLoaded()) return;
      montarCamadasDeTrabalho();
    });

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
    const soltar = () => {
      if (pintando.current) onFimTracoRef.current?.();
      pintando.current = false;
    };
    m.on("mouseup", soltar);
    m.on("touchend", soltar);
    window.addEventListener("mouseup", soltar);

    m.on("mousemove", (e: maplibregl.MapMouseEvent) => {
      const { modo: md } = estado.current;
      if (md !== "mover") {
        const preview = m.getSource("pincel-preview") as maplibregl.GeoJSONSource | undefined;
        preview?.setData({ type: "FeatureCollection", features: [anelPincel(e.lngLat.lat, e.lngLat.lng, RAIO_PINCEL_M[estado.current.pincel])] });
        if (pintando.current) aplicarPincel(e.lngLat.lat, e.lngLat.lng);
      }
      const cel = celulaDoEvento(e);
      if (!cel) return;
      const chave = chaveCelula(cel.linha, cel.coluna);
      const dona = estado.current.zonas.find((z) => z.ativa !== false && z.celulas.includes(chave));
      if (dona) {
        const { origem: o } = estado.current;
        const distanciaKm = o ? distanciaKmEntre(o.lat, o.lng, cel.lat, cel.lng) : 0;
        setTooltip({ x: e.point.x, y: e.point.y, nome: dona.nome, taxa: dona.taxa, tempo: dona.tempoMin, distanciaKm });
      } else setTooltip(null);
    });
    m.on("mouseout", () => setTooltip(null));

    const obs = new ResizeObserver(() => m.resize());
    obs.observe(caixa.current);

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
    const m = mapa.current;
    if (!m?.getSource("grade-pintada") || !origem) return;
    const src = m.getSource("grade-pintada") as maplibregl.GeoJSONSource | undefined;
    const features: GeoJSON.Feature[] = [];
    zonas.forEach((z, i) => {
      if (z.ativa === false) return;
      for (const c of z.celulas) features.push({ ...poligonoCelula(origem.lat, origem.lng, c), properties: { chave: c, cor: CORES_ZONA[i % CORES_ZONA.length] } });
    });
    src?.setData({ type: "FeatureCollection", features });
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
          {tooltip.nome} · {tooltip.distanciaKm.toFixed(1).replace(".", ",")} km
          {tooltip.tempo ? ` · ${tooltip.tempo} min` : ""} · R$ {tooltip.taxa.toFixed(2).replace(".", ",")}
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
