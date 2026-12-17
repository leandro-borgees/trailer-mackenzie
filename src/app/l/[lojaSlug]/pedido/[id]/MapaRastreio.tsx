"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

type Ponto = { lat: number; lng: number };

const icone = (emoji: string) =>
  L.divIcon({
    className: "",
    html: `<span style="display:grid;place-items:center;width:38px;height:38px;border-radius:999px;background:#fff;box-shadow:0 3px 10px rgba(0,0,0,.28);font-size:21px">${emoji}</span>`,
    iconSize: [38, 38],
    iconAnchor: [19, 19],
  });

export default function MapaRastreio({ entregador, destino }: { entregador: Ponto; destino: Ponto | null }) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const moto = useRef<L.Marker | null>(null);
  const { lat, lng } = entregador;
  const dLat = destino?.lat;
  const dLng = destino?.lng;

  useEffect(() => {
    const m = L.map(caixa.current!, { zoomControl: false }).setView([lat, lng], 15);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    moto.current = L.marker([lat, lng], { icon: icone("🛵"), title: "Entregador", zIndexOffset: 1000 }).addTo(m);
    if (dLat != null && dLng != null) {
      L.marker([dLat, dLng], { icon: icone("🏠"), title: "Seu endereço" }).addTo(m);
      m.fitBounds(L.latLngBounds([lat, lng], [dLat, dLng]), { padding: [50, 50], maxZoom: 16 });
    }
    mapa.current = m;
    return () => {
      m.remove();
      mapa.current = null;
      moto.current = null;
    };
    // o mapa é criado uma vez por destino; a posição do entregador anda no efeito abaixo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dLat, dLng]);

  useEffect(() => {
    const m = mapa.current;
    if (!m || !moto.current) return;
    moto.current.setLatLng([lat, lng]);
    if (!m.getBounds().pad(-0.1).contains([lat, lng])) m.panTo([lat, lng]);
  }, [lat, lng]);

  return <div ref={caixa} className="h-full w-full" />;
}
