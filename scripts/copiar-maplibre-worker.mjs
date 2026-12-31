// O maplibre-gl calcula sozinho a URL do seu worker a partir do próprio chunk (import.meta.url),
// mas esse caminho fica dentro de node_modules e o Next não o serve. Por isso o editor de áreas de
// entrega (MapaZonasPintura.tsx) aponta pra uma cópia estática via maplibregl.setWorkerUrl(); este
// script mantém essa cópia em sincronia com a versão instalada (roda no postinstall).
import { copyFileSync, mkdirSync } from "node:fs";

const origem = "node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs";
const destino = "public/vendor/maplibre-gl-worker.mjs";

try {
  mkdirSync("public/vendor", { recursive: true });
  copyFileSync(origem, destino);
} catch {
  // sem maplibre-gl instalado (ex.: ambiente que não roda o editor de mapa): não impede o build
}
