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
/** zoom de abertura: bairro inteiro (o Google abre assim; 16+ já corta o bairro, de rua) */
const ZOOM_BAIRRO = 15;

export interface ZonaMapa {
  nome: string;
  taxa: number;
  tempoMin?: string;
  celulas: string[];
  ativa: boolean;
  /** zona de exclusão ("não entrego aqui"): tooltip mostra isso em vez da taxa */
  exclusao?: boolean;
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
  /** desenha (ou, com null, apaga) o contorno pontilhado de um município buscado, em [lng,lat] */
  desenharLimite(anel: [number, number][] | null): void;
}

/** Cor do ícone de POI por categoria (OpenMapTiles `poi.class`) — só existe na MapTiler (o OpenFreeMap
 * não publica a camada `poi` nos tiles grátis: conferido direto nos tiles antes de codar). */
const COR_POI: [string, string][] = [
  ["restaurant", "#EA580C"],
  ["fast_food", "#EA580C"],
  ["cafe", "#92400E"],
  ["bar", "#92400E"],
  ["bank", "#1D4ED8"],
  ["hospital", "#DC2626"],
  ["pharmacy", "#DC2626"],
  ["school", "#7C3AED"],
  ["college", "#7C3AED"],
  ["fuel", "#0891B2"],
  ["supermarket", "#059669"],
  ["grocery", "#059669"],
  ["hotel", "#9333EA"],
  ["lodging", "#9333EA"],
  ["park", "#16A34A"],
  ["bus", "#475569"],
  ["bus_stop", "#475569"],
];

/** POIs por categoria + escudo de rodovia (número da rota) — só quando a base é a MapTiler (tem as
 * camadas `poi` e `ref` em `transportation_name`; o OpenFreeMap grátis não tem). */
function camadasPoiRodovia(): maplibregl.LayerSpecification[] {
  const matchCor: unknown[] = ["match", ["get", "class"]];
  for (const [classe, cor] of COR_POI) matchCor.push(classe, cor);
  matchCor.push("#6B7280");
  return [
    {
      id: "poi-ponto",
      type: "circle",
      source: "base",
      "source-layer": "poi",
      minzoom: 15,
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 15, 3, 18, 6],
        "circle-color": matchCor as unknown as maplibregl.ExpressionSpecification,
        "circle-stroke-width": 1,
        "circle-stroke-color": "#ffffff",
      },
    },
    {
      id: "poi-rotulo",
      type: "symbol",
      source: "base",
      "source-layer": "poi",
      minzoom: 16.5,
      layout: { "text-field": ["get", "name"], "text-size": 10, "text-font": ["Noto Sans Regular"], "text-offset": [0, 1.1], "text-anchor": "top" },
      paint: { "text-color": "#3C4043", "text-halo-color": "#ffffff", "text-halo-width": 1.3 },
    },
    {
      id: "rodovia-escudo",
      type: "symbol",
      source: "base",
      "source-layer": "transportation_name",
      filter: ["all", ["in", "class", "motorway", "trunk"], ["has", "ref"]],
      minzoom: 11,
      layout: {
        "symbol-placement": "point",
        "icon-image": "escudo-rodovia",
        "icon-text-fit": "both",
        "icon-text-fit-padding": [3, 6, 3, 6],
        "text-field": ["get", "ref"],
        "text-size": 10,
        "text-font": ["Noto Sans Bold"],
      },
      paint: { "text-color": "#2B1A12" },
    },
  ];
}

/** Desenha num canvas de memória um retângulo amarelo arredondado (o "escudo" de rodovia) e registra
 * como imagem 9-slice (stretch-x/y) no mapa, pra `icon-text-fit: "both"` esticar só o miolo e nunca
 * borrar as quinas — precisa ser repetido a cada troca de estilo, porque `setStyle` descarta as
 * imagens junto com o resto. */
function registrarEscudoRodovia(m: MapLibreMap) {
  if (m.hasImage("escudo-rodovia")) return;
  const tam = 24;
  const canvas = document.createElement("canvas");
  canvas.width = tam;
  canvas.height = tam;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#FBBF24";
  ctx.strokeStyle = "#78350F";
  ctx.lineWidth = 2;
  const r = 5;
  ctx.beginPath();
  ctx.moveTo(r, 1);
  ctx.arcTo(tam - 1, 1, tam - 1, tam - 1, r);
  ctx.arcTo(tam - 1, tam - 1, 1, tam - 1, r);
  ctx.arcTo(1, tam - 1, 1, 1, r);
  ctx.arcTo(1, 1, tam - 1, 1, r);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  const img = ctx.getImageData(0, 0, tam, tam);
  m.addImage("escudo-rodovia", img, { content: [6, 6, tam - 6, tam - 6], stretchX: [[6, tam - 6]], stretchY: [[6, tam - 6]] });
}

/** Camadas de rótulo/rua reaproveitadas tanto no mapa normal quanto por cima do satélite (hybrid). */
function camadasVias(cor: string, halo: string): maplibregl.LayerSpecification[] {
  return [
    {
      id: "ruas-contorno",
      type: "line",
      source: "base",
      "source-layer": "transportation",
      filter: ["in", "class", "minor", "service", "track", "primary", "secondary", "tertiary", "trunk", "motorway"],
      paint: { "line-color": cor === "#FDFDFD" ? "#CBD6E2" : "#000000", "line-opacity": cor === "#FDFDFD" ? 1 : 0.35, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.4, 16, 8] },
      minzoom: 11,
    },
    {
      id: "ruas-secundarias",
      type: "line",
      source: "base",
      "source-layer": "transportation",
      filter: ["in", "class", "minor", "service", "track"],
      paint: { "line-color": cor, "line-opacity": cor === "#FDFDFD" ? 1 : 0.65, "line-width": ["interpolate", ["linear"], ["zoom"], 13, 1, 17, 4] },
      minzoom: 13,
    },
    {
      id: "ruas-principais",
      type: "line",
      source: "base",
      "source-layer": "transportation",
      filter: ["in", "class", "primary", "secondary", "tertiary", "trunk", "motorway"],
      paint: { "line-color": cor, "line-opacity": cor === "#FDFDFD" ? 1 : 0.85, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.5, 16, 7] },
    },
    {
      id: "rotulo-rua",
      type: "symbol",
      source: "base",
      "source-layer": "transportation_name",
      minzoom: 15,
      layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-size": 11, "text-font": ["Noto Sans Regular"] },
      paint: { "text-color": cor === "#FDFDFD" ? "#5F6368" : "#ffffff", "text-halo-color": halo, "text-halo-width": 1.2 },
    },
    {
      id: "rotulo-rua-principal",
      type: "symbol",
      source: "base",
      "source-layer": "transportation_name",
      filter: ["in", "class", "primary", "secondary", "tertiary", "trunk", "motorway"],
      minzoom: 13,
      layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-size": 13, "text-font": ["Noto Sans Bold"] },
      paint: { "text-color": cor === "#FDFDFD" ? "#57534E" : "#ffffff", "text-halo-color": halo, "text-halo-width": 1.4 },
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
      paint: { "text-color": cor === "#FDFDFD" ? "#70757A" : "#ffffff", "text-halo-color": halo, "text-halo-width": 1.6 },
    },
    {
      id: "rotulo-municipio",
      type: "symbol",
      source: "base",
      "source-layer": "place",
      filter: ["in", "class", "town", "city"],
      layout: { "text-field": ["get", "name"], "text-size": ["interpolate", ["linear"], ["zoom"], 9, 14, 13, 18], "text-font": ["Noto Sans Bold"] },
      paint: { "text-color": cor === "#FDFDFD" ? "#3C4043" : "#ffffff", "text-halo-color": halo, "text-halo-width": 1.8 },
    },
  ];
}

/** Estilo "ruas" em cima do tile vetorial aberto (OpenFreeMap/OpenMapTiles), no padrão Google Maps:
 * fundo cinza-branco claríssimo, ruas brancas com contorno, avenidas em amarelo pálido, parque e água
 * suaves, prédios 3D extrudados no zoom de rua, rótulo de bairro grande e de rua com hierarquia. */
function estiloRuas(): maplibregl.StyleSpecification {
  const chave = process.env.NEXT_PUBLIC_MAPTILER_KEY;
  // com a chave da MapTiler, troca a fonte vetorial: mesmo esquema OpenMapTiles (as camadas
  // transportation/place/water/landuse/building usadas acima continuam valendo), mas com as camadas
  // `poi` e `ref` de rodovia preenchidas de verdade — conferido nos tiles: o OpenFreeMap grátis não
  // tem POI nenhum (0 feições na camada "poi" testado ao vivo, mesmo em zoom de rua numa área urbana).
  const baseUrl = chave ? `https://api.maptiler.com/tiles/v3/tiles.json?key=${chave}` : "https://tiles.openfreemap.org/planet";
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: { base: { type: "vector", url: baseUrl } },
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
      ...camadasVias("#FDFDFD", "#ffffff").slice(0, 3),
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
      ...camadasVias("#FDFDFD", "#ffffff").slice(3),
      ...(chave ? camadasPoiRodovia() : []),
    ],
  };
}

/** Satélite "híbrido" (igual ao Google): foto aérea da MapTiler por baixo + ruas/rótulos do tile
 * vetorial aberto por cima, em branco com halo escuro (chave em NEXT_PUBLIC_MAPTILER_KEY; conta
 * gratuita, até 100 mil carregamentos/mês). Sem a env, cai pro Esri como reserva — só a foto, sem
 * rótulo (Esri não tem tile vetorial livre equivalente pra sobrepor). */
function estiloSatelite(): maplibregl.StyleSpecification {
  const chave = process.env.NEXT_PUBLIC_MAPTILER_KEY;
  const tiles = chave
    ? [`https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=${chave}`]
    : ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"];
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: {
      sat: { type: "raster", tiles, tileSize: 256, attribution: chave ? "© MapTiler © OpenStreetMap contributors" : "Esri, Maxar, Earthstar Geographics", maxzoom: 20 },
      ...(chave ? { base: { type: "vector" as const, url: `https://api.maptiler.com/tiles/v3/tiles.json?key=${chave}` } } : {}),
    },
    layers: [
      { id: "fundo", type: "background", paint: { "background-color": "#1a1a1a" } },
      { id: "sat", type: "raster", source: "sat" },
      ...(chave ? camadasVias("#ffffff", "#000000") : []),
      ...(chave ? camadasPoiRodovia() : []),
    ],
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
function poligonoCelula(latOrigem: number, lngOrigem: number, chave: string): { feature: GeoJSON.Feature; cantos: [number, number][] } {
  const { lat0, lng0, lat1, lng1 } = limitesCelula(latOrigem, lngOrigem, chave);
  const anel: [number, number][] = [
    [lng0, lat0],
    [lng1, lat0],
    [lng1, lat1],
    [lng0, lat1],
    [lng0, lat0],
  ];
  return { feature: { type: "Feature", properties: { chave }, geometry: { type: "Polygon", coordinates: [anel] } }, cantos: anel.slice(0, 4) };
}

/** Fecho convexo (algoritmo de Andrew/monotone chain) — usado pra desenhar a "mancha" de cada zona
 * quando afastado (município/região), onde as células individuais ficariam pequenas demais pra ver. */
function fechoConvexo(pontos: [number, number][]): [number, number][] {
  const vistos = new Set<string>();
  const unicos: [number, number][] = [];
  for (const p of pontos) {
    const k = `${p[0]},${p[1]}`;
    if (!vistos.has(k)) {
      vistos.add(k);
      unicos.push(p);
    }
  }
  if (unicos.length < 3) return unicos;
  const s = unicos.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const p of s) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: [number, number][] = [];
  for (let i = s.length - 1; i >= 0; i--) {
    const p = s[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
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
    /** camada inicial (satélite é o padrão aprovado pelo dono; "ruas" quando o usuário já trocou antes). */
    estiloInicial?: EstiloMapa;
  }
>(function MapaZonasPintura({ origem, zonas, zonaAtivaIdx, modo, pincel, onPintar, onFimTraco, corPincel, onEstado, estiloInicial }, ref) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapLibreMap | null>(null);
  const pintando = useRef(false);
  const ultimoPonto = useRef<{ lat: number; lng: number } | null>(null);
  const limiteAtualRef = useRef<[number, number][] | null>(null);
  const [tooltip, setTooltip] = useState<{ x: number; y: number; nome: string; taxa: number; tempo?: string; distanciaKm: number; exclusao?: boolean } | null>(null);
  const [suportado, setSuportado] = useState(true);
  const semWebglRef = useRef(false);
  const pitch3dRef = useRef(false);
  const estiloRef = useRef<EstiloMapa>(estiloInicial ?? "satelite");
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
    irPara(lat: number, lng: number, zoom = ZOOM_BAIRRO) {
      mapa.current?.flyTo({ center: [lng, lat], zoom, duration: 700 });
    },
    enquadrar(sw: [number, number], ne: [number, number]) {
      mapa.current?.fitBounds([sw, ne], { padding: 60, duration: 700 });
    },
    voltarParaLoja() {
      const o = estado.current.origem;
      if (o) mapa.current?.flyTo({ center: [o.lng, o.lat], zoom: ZOOM_BAIRRO, duration: 600 });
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
      // diff:false força o MapLibre a trocar o estilo inteiro em vez de tentar comparar/reaproveitar
      // (a diferença entre o vetorial e o raster faz o diff falhar silenciosamente em alguns casos, e
      // as camadas de trabalho — pintura, pincel, limite — nunca mais voltavam depois de alternar).
      mapa.current.setStyle(estiloRef.current === "ruas" ? estiloRuas() : estiloSatelite(), { diff: false });
      avisarEstado();
    },
    desenharLimite(anel: [number, number][] | null) {
      limiteAtualRef.current = anel;
      const src = mapa.current?.getSource("limite-municipio") as maplibregl.GeoJSONSource | undefined;
      src?.setData({ type: "FeatureCollection", features: anel ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [...anel, anel[0]] } }] : [] });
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
      style: semWebgl ? { version: 8, sources: {}, layers: [{ id: "fundo", type: "background", paint: { "background-color": "#F8F9FA" } }] } : estiloRef.current === "satelite" ? estiloSatelite() : estiloRuas(),
      center: [centro.lng, centro.lat],
      zoom: origem ? ZOOM_BAIRRO : 4,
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
      const manchas: GeoJSON.Feature[] = [];
      zs.forEach((z, i) => {
        if (z.ativa === false) return;
        const cor = CORES_ZONA[i % CORES_ZONA.length];
        const cantosDaZona: [number, number][] = [];
        for (const c of z.celulas) {
          const { feature, cantos } = poligonoCelula(o.lat, o.lng, c);
          features.push({ ...feature, properties: { chave: c, cor } });
          cantosDaZona.push(...cantos);
        }
        if (cantosDaZona.length >= 3) {
          const anel = fechoConvexo(cantosDaZona);
          manchas.push({ type: "Feature", properties: { cor }, geometry: { type: "Polygon", coordinates: [[...anel, anel[0]]] } });
        }
      });
      const src = m.getSource("grade-pintada") as maplibregl.GeoJSONSource | undefined;
      src?.setData({ type: "FeatureCollection", features });
      const srcMancha = m.getSource("zonas-mancha") as maplibregl.GeoJSONSource | undefined;
      srcMancha?.setData({ type: "FeatureCollection", features: manchas });
    }

    // sources/layers de trabalho (mancha afastada + grade pintada + prévia do pincel + limite do
    // município) somem a cada troca de estilo (setStyle substitui tudo); recriamos aqui, chamado tanto
    // no 1º carregamento quanto depois de alternar Mapa/Satélite.
    function montarCamadasDeTrabalho() {
      registrarEscudoRodovia(m);
      if (!m.getSource("zonas-mancha")) {
        // tolerance:0 desliga a simplificação do geojson-vt (a lib de tiles interna do MapLibre):
        // sem isso, afastado o bastante ela já descarta o polígono inteiro da mancha por ser "pequeno
        // demais" pra aquele nível — a área pintada sumia de verdade, não só ficava sem opacidade.
        m.addSource("zonas-mancha", { type: "geojson", data: { type: "FeatureCollection", features: [] }, tolerance: 0 });
        // visível só afastado (município/região) — zoom 14+ a pintura real (grade) já cobre o lugar
        m.addLayer({
          id: "mancha-fill",
          type: "fill",
          source: "zonas-mancha",
          paint: { "fill-color": ["get", "cor"], "fill-opacity": ["interpolate", ["linear"], ["zoom"], 10, 0.5, 14, 0] },
        });
        m.addLayer({
          id: "mancha-linha",
          type: "line",
          source: "zonas-mancha",
          paint: { "line-color": ["get", "cor"], "line-width": 2, "line-opacity": ["interpolate", ["linear"], ["zoom"], 10, 0.9, 14, 0] },
        });
      }
      if (!m.getSource("grade-pintada")) {
        m.addSource("grade-pintada", { type: "geojson", data: { type: "FeatureCollection", features: [] }, tolerance: 0 });
        m.addLayer({
          id: "grade-fill",
          type: "fill",
          source: "grade-pintada",
          paint: { "fill-color": ["get", "cor"], "fill-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0, 14, 0.45] },
        });
        m.addLayer({
          id: "grade-linha",
          type: "line",
          source: "grade-pintada",
          paint: { "line-color": ["get", "cor"], "line-width": 1.5, "line-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0, 14, 0.85] },
        });
      }
      if (!m.getSource("limite-municipio")) {
        m.addSource("limite-municipio", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        m.addLayer({
          id: "limite-municipio-linha",
          type: "line",
          source: "limite-municipio",
          paint: { "line-color": "#E11D48", "line-width": 2.5, "line-dasharray": [2, 1.5] },
        });
      }
      if (!m.getSource("pincel-preview")) {
        m.addSource("pincel-preview", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        m.addLayer({ id: "pincel-fill", type: "fill", source: "pincel-preview", paint: { "fill-color": estado.current.corPincel, "fill-opacity": 0.12 } });
        m.addLayer({ id: "pincel-linha", type: "line", source: "pincel-preview", paint: { "line-color": estado.current.corPincel, "line-width": 2 } });
      }
      redesenharGrade();
      if (limiteAtualRef.current) {
        const src = m.getSource("limite-municipio") as maplibregl.GeoJSONSource | undefined;
        src?.setData({ type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [...limiteAtualRef.current, limiteAtualRef.current[0]] } }] });
      }
    }

    function recriarMarcador() {
      marcador?.remove();
      if (!origem) {
        marcador = null;
        return;
      }
      const el = document.createElement("div");
      el.style.display = "flex";
      el.style.flexDirection = "column";
      el.style.alignItems = "center";
      el.style.pointerEvents = "none";
      el.innerHTML = `
        <div style="background:#2B1A12;color:#fff;font:700 11px 'Noto Sans',sans-serif;padding:3px 8px;border-radius:999px;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.35);margin-bottom:3px;">Sua loja</div>
        <div style="width:14px;height:14px;border-radius:50% 50% 50% 0;background:#F2A007;border:2px solid #2B1A12;transform:rotate(-45deg);box-shadow:0 1px 3px rgba(0,0,0,.4);"></div>
      `;
      marcador = new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat([origem.lng, origem.lat]).addTo(m);
    }

    m.on("load", () => {
      if (origem) {
        // chegada suave na loja: entra de longe e "pousa" no zoom de bairro, como o Google abrindo um local
        m.flyTo({ center: [origem.lng, origem.lat], zoom: ZOOM_BAIRRO, duration: 1000 });
      }
      recriarMarcador();
      montarCamadasDeTrabalho();
    });
    // depois de alternar Mapa/Satélite (setStyle troca tudo: refaz grade/pincel/limite e o pin na hora
    // — o marcador em si é DOM e sobrevive ao setStyle, mas recriar aqui também é defesa redundante
    // caso o navegador descarte o container do mapa no meio da troca)
    m.on("style.load", () => {
      // sem o guard isStyleLoaded(): ele podia dar false bem na hora em que "style.load" dispara (a
      // troca ruas<->satélite mistura fonte vetorial e raster) e abortava a remontagem em silêncio —
      // foi exatamente esse o bug real da pintura sumindo ao alternar satélite e não voltar nunca mais.
      montarCamadasDeTrabalho();
      if (!marcador?.getElement().isConnected) recriarMarcador();
    });
    // defesa redundante: se por algum motivo o style.load disparar antes de os tiles existirem e a 1ª
    // tentativa falhar silenciosamente, o "idle" seguinte tenta de novo (idempotente).
    m.on("idle", () => {
      if (!m.getSource("grade-pintada")) montarCamadasDeTrabalho();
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

    const acumuladoRef = { current: null as Set<string> | null };

    function aplicarPincel(lat: number, lng: number) {
      const { zonas: zs, zonaAtivaIdx: idx, modo: md } = estado.current;
      if (idx == null || md === "mover") return;
      if (!acumuladoRef.current) acumuladoRef.current = new Set(zs[idx]?.celulas ?? []);
      const alvo = celulasDoPincel(lat, lng);
      if (md === "pintar") for (const c of alvo) acumuladoRef.current.add(c);
      else for (const c of alvo) acumuladoRef.current.delete(c);
      onPintarRef.current(Array.from(acumuladoRef.current));
    }

    /** pincel contínuo: interpola o segmento entre o ponto anterior e o atual, pra arrastar rápido não
     * deixar buraco entre duas posições distantes de mousemove. */
    function aplicarPincelContinuo(lat: number, lng: number) {
      const anterior = ultimoPonto.current;
      ultimoPonto.current = { lat, lng };
      if (!anterior) {
        aplicarPincel(lat, lng);
        return;
      }
      const distM = distanciaKmEntre(anterior.lat, anterior.lng, lat, lng) * 1000;
      const passoM = TAMANHO_CELULA_M / 2;
      const passos = Math.min(60, Math.max(1, Math.ceil(distM / passoM)));
      for (let i = 1; i <= passos; i++) {
        const t = i / passos;
        aplicarPincel(anterior.lat + (lat - anterior.lat) * t, anterior.lng + (lng - anterior.lng) * t);
      }
    }

    m.on("mousedown", (e: maplibregl.MapMouseEvent) => {
      if (estado.current.modo === "mover") return;
      pintando.current = true;
      acumuladoRef.current = null;
      ultimoPonto.current = { lat: e.lngLat.lat, lng: e.lngLat.lng };
      aplicarPincel(e.lngLat.lat, e.lngLat.lng);
    });
    m.on("touchstart", (e: maplibregl.MapTouchEvent) => {
      if (estado.current.modo === "mover") return;
      pintando.current = true;
      acumuladoRef.current = null;
      ultimoPonto.current = { lat: e.lngLat.lat, lng: e.lngLat.lng };
      aplicarPincel(e.lngLat.lat, e.lngLat.lng);
    });
    const soltar = () => {
      if (pintando.current) onFimTracoRef.current?.();
      pintando.current = false;
      acumuladoRef.current = null;
      ultimoPonto.current = null;
    };
    m.on("mouseup", soltar);
    m.on("touchend", soltar);
    window.addEventListener("mouseup", soltar);

    m.on("mousemove", (e: maplibregl.MapMouseEvent) => {
      const { modo: md } = estado.current;
      if (md !== "mover") {
        const preview = m.getSource("pincel-preview") as maplibregl.GeoJSONSource | undefined;
        preview?.setData({ type: "FeatureCollection", features: [anelPincel(e.lngLat.lat, e.lngLat.lng, RAIO_PINCEL_M[estado.current.pincel])] });
        if (pintando.current) aplicarPincelContinuo(e.lngLat.lat, e.lngLat.lng);
      }
      const cel = celulaDoEvento(e);
      if (!cel) return;
      const chave = chaveCelula(cel.linha, cel.coluna);
      const dona = estado.current.zonas.find((z) => z.ativa !== false && z.celulas.includes(chave));
      if (dona) {
        const { origem: o } = estado.current;
        const distanciaKm = o ? distanciaKmEntre(o.lat, o.lng, cel.lat, cel.lng) : 0;
        setTooltip({ x: e.point.x, y: e.point.y, nome: dona.nome, taxa: dona.taxa, tempo: dona.tempoMin, distanciaKm, exclusao: dona.exclusao });
      } else setTooltip(null);
    });
    m.on("mouseout", () => setTooltip(null));

    const obs = new ResizeObserver(() => m.resize());
    obs.observe(caixa.current);

    return () => {
      obs.disconnect();
      window.removeEventListener("mouseup", soltar);
      marcador?.remove();
      m.remove();
      mapa.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // redesenha a grade pintada (e a mancha afastada) quando as zonas/celulas mudam (sem recriar o mapa)
  useEffect(() => {
    const m = mapa.current;
    if (!m?.getSource("grade-pintada") || !origem) return;
    const features: GeoJSON.Feature[] = [];
    const manchas: GeoJSON.Feature[] = [];
    zonas.forEach((z, i) => {
      if (z.ativa === false) return;
      const cor = CORES_ZONA[i % CORES_ZONA.length];
      const cantosDaZona: [number, number][] = [];
      for (const c of z.celulas) {
        const { feature, cantos } = poligonoCelula(origem.lat, origem.lng, c);
        features.push({ ...feature, properties: { chave: c, cor } });
        cantosDaZona.push(...cantos);
      }
      if (cantosDaZona.length >= 3) {
        const anel = fechoConvexo(cantosDaZona);
        manchas.push({ type: "Feature", properties: { cor }, geometry: { type: "Polygon", coordinates: [[...anel, anel[0]]] } });
      }
    });
    (m.getSource("grade-pintada") as maplibregl.GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features });
    (m.getSource("zonas-mancha") as maplibregl.GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: manchas });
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
          {tooltip.exclusao
            ? " · sem entrega aqui"
            : `${tooltip.tempo ? ` · ${tooltip.tempo} min` : ""} · R$ ${tooltip.taxa.toFixed(2).replace(".", ",")}`}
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
