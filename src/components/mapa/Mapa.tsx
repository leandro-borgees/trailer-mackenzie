"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Crosshair } from "lucide-react";
import { cn } from "@/lib/cn";

export type TipoPonto = "loja" | "destino" | "entregador" | "outro";
export interface PontoMapa {
  id: string;
  lat: number;
  lng: number;
  tipo: TipoPonto;
  rotulo: string;
}

const desenho: Record<TipoPonto, string> = {
  loja: '<path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v11h16V9"/><path d="M9 20v-6h6v6"/>',
  destino: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/>',
  entregador: '<circle cx="5.5" cy="17" r="3"/><circle cx="18.5" cy="17" r="3"/><path d="M8.5 17H15l-2-7h4l2 4M9 7h4"/>',
  outro: '<circle cx="12" cy="12" r="4"/>',
};
const cor: Record<TipoPonto, string> = { loja: "#4a2c1d", destino: "#e0a526", entregador: "#4a2c1d", outro: "#8c7565" };

function icone(tipo: TipoPonto) {
  const t = tipo === "outro" ? 26 : 40;
  return L.divIcon({
    className: cn("mv-pino", tipo === "entregador" && "mv-pino-anda"),
    html: `<span style="display:grid;place-items:center;width:${t}px;height:${t}px;border-radius:999px;background:${cor[tipo]};border:3px solid #fff;box-shadow:0 3px 10px rgba(74,44,29,.3)"><svg width="${t - 20 < 12 ? 12 : t - 20}" height="${t - 20 < 12 ? 12 : t - 20}" viewBox="0 0 24 24" fill="none" stroke="${tipo === "destino" ? "#4a2c1d" : "#fff"}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${desenho[tipo]}</svg></span>`,
    iconSize: [t, t],
    iconAnchor: [t / 2, t / 2],
  });
}

/** Mapa das três telas de entrega. Os marcadores andam sem recriar o mapa; o enquadramento só muda
 * quando `foco` muda (abrir, selecionar) ou no botão. `rota` só existe quando vem de um roteador. */
export default function Mapa({
  pontos,
  rota,
  foco,
  onEscolher,
  className,
}: {
  pontos: PontoMapa[];
  rota?: [number, number][] | null;
  foco: { chave: string; ids?: string[]; /** px cobertos por um cartão à esquerda */ esquerda?: number };
  onEscolher?: (id: string) => void;
  className?: string;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const marcas = useRef(new Map<string, L.Marker>());
  const linha = useRef<L.Polyline | null>(null);
  const focado = useRef("");
  const escolher = useRef(onEscolher);
  const atual = useRef({ pontos, foco });
  useEffect(() => {
    escolher.current = onEscolher;
    atual.current = { pontos, foco };
  });

  function enquadrar() {
    const m = mapa.current;
    if (!m) return;
    const { pontos: ps, foco: f } = atual.current;
    const alvo = f.ids?.length ? ps.filter((p) => f.ids!.includes(p.id)) : ps;
    const lista = alvo.length ? alvo : ps;
    if (lista.length === 1) m.setView([lista[0].lat, lista[0].lng], 15);
    else if (lista.length > 1) m.fitBounds(L.latLngBounds(lista.map((p) => [p.lat, p.lng])), { paddingTopLeft: [56 + (f.esquerda && m.getSize().x > 560 ? f.esquerda : 0), 56], paddingBottomRight: [56, 56], maxZoom: 16 });
  }

  useEffect(() => {
    const m = L.map(caixa.current!, { scrollWheelZoom: false, zoomControl: false }).setView([-15.8, -47.9], 4);
    L.control.zoom({ position: "topright", zoomInTitle: "Aproximar", zoomOutTitle: "Afastar" }).addTo(m);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      referrerPolicy: "strict-origin",
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    mapa.current = m;
    const obs = new ResizeObserver(() => m.invalidateSize());
    obs.observe(caixa.current!);
    const guardadas = marcas.current;
    return () => {
      obs.disconnect();
      m.remove();
      mapa.current = null;
      guardadas.clear();
      linha.current = null;
      focado.current = "";
    };
  }, []);

  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    const vivos = new Set(pontos.map((p) => p.id));
    marcas.current.forEach((marca, id) => {
      if (vivos.has(id)) return;
      marca.remove();
      marcas.current.delete(id);
    });
    for (const p of pontos) {
      let marca = marcas.current.get(p.id);
      if (!marca) {
        // rótulo entra como texto (nome de cliente nunca vira HTML)
        const balao = document.createElement("span");
        balao.textContent = p.rotulo;
        marca = L.marker([p.lat, p.lng], { icon: icone(p.tipo), title: p.rotulo, alt: p.rotulo }).bindPopup(balao).addTo(m);
        marca.on("click", () => escolher.current?.(p.id));
        marca.options.title = p.rotulo;
        marcas.current.set(p.id, marca);
      } else {
        marca.setLatLng([p.lat, p.lng]);
        if (marca.options.title !== p.rotulo || marca.getElement()?.dataset.tipo !== p.tipo) marca.setIcon(icone(p.tipo));
      }
      const el = marca.getElement();
      if (el) el.dataset.tipo = p.tipo;
      marca.setZIndexOffset(p.tipo === "entregador" ? 1000 : p.tipo === "outro" ? -100 : 0);
    }
    if (focado.current !== foco.chave && pontos.length) {
      focado.current = foco.chave;
      enquadrar();
    }
  }, [pontos, foco]);

  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    if (!rota?.length) {
      linha.current?.remove();
      linha.current = null;
    } else if (linha.current) linha.current.setLatLngs(rota);
    else linha.current = L.polyline(rota, { color: "#4a2c1d", weight: 5, opacity: 0.9, className: "mv-rota" }).addTo(m);
  }, [rota]);

  return (
    <div className={cn("relative isolate overflow-hidden", className)}>
      <div ref={caixa} className="mv-mapa size-full" role="region" aria-label="Mapa da entrega" />
      <button
        type="button"
        onClick={enquadrar}
        aria-label="Reenquadrar o mapa"
        title="Reenquadrar"
        className="absolute bottom-7 right-2.5 z-[500] grid size-11 place-items-center rounded-lg border border-black/15 bg-white text-navy shadow-md active:scale-95"
      >
        <Crosshair className="size-5" />
      </button>
    </div>
  );
}
