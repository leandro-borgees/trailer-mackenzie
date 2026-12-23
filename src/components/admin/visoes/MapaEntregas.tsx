"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export interface PontoMapa {
  lat: number;
  lng: number;
  tipo: "loja" | "destino" | "entregador";
  rotulo: string;
}

const EMOJI = { loja: "🏪", destino: "📦", entregador: "🛵" };

export default function MapaEntregas({ pontos }: { pontos: PontoMapa[] }) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const camada = useRef<L.LayerGroup | null>(null);
  const enquadrado = useRef(0);

  useEffect(() => {
    const m = L.map(caixa.current!, { scrollWheelZoom: false }).setView([pontos[0].lat, pontos[0].lng], 14);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    camada.current = L.layerGroup().addTo(m);
    mapa.current = m;
    return () => {
      m.remove();
      mapa.current = null;
      enquadrado.current = 0;
    };
    // o mapa é criado uma vez; os pontos são redesenhados no efeito abaixo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = mapa.current;
    if (!m || !camada.current) return;
    camada.current.clearLayers();
    for (const p of pontos) {
      // nome de cliente entra como texto, nunca como HTML
      const balao = document.createElement("span");
      balao.textContent = p.rotulo;
      const icon = L.divIcon({
        className: "",
        html: `<span style="display:grid;place-items:center;width:34px;height:34px;border-radius:999px;background:#fff;box-shadow:0 3px 10px rgba(0,0,0,.28);font-size:18px">${EMOJI[p.tipo]}</span>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      });
      L.marker([p.lat, p.lng], { icon, title: p.rotulo }).bindPopup(balao).addTo(camada.current);
    }
    // reenquadra só quando a quantidade de pontos muda, para não tirar o zoom de quem está olhando
    if (pontos.length !== enquadrado.current && pontos.length > 1) m.fitBounds(L.latLngBounds(pontos.map((p) => [p.lat, p.lng])), { padding: [40, 40], maxZoom: 16 });
    enquadrado.current = pontos.length;
  }, [pontos]);

  return <div ref={caixa} className="h-96 w-full overflow-hidden rounded-xl" />;
}
