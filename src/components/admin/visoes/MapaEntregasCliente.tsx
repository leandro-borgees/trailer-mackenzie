"use client";

import dynamic from "next/dynamic";
import type { PontoMapa } from "./MapaEntregas";

// o Leaflet usa `window`: só carrega no navegador
const Mapa = dynamic(() => import("./MapaEntregas"), { ssr: false, loading: () => <div className="h-96 rounded-xl bg-admin-muted" /> });

export function MapaEntregasCliente({ pontos }: { pontos: PontoMapa[] }) {
  return <Mapa pontos={pontos} />;
}
