"use client";

import dynamic from "next/dynamic";

export type { PontoMapa, TipoPonto } from "./Mapa";

// o Leaflet usa `window`: só carrega no navegador
export const MapaCliente = dynamic(() => import("./Mapa"), { ssr: false, loading: () => <div className="h-full min-h-48 w-full animate-pulse bg-black/5" /> });
