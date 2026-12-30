"use client";

// Editor de áreas de entrega desenhadas no mapa (polígono por clique), parecido com o do
// Portal do Parceiro do iFood. Desenha, mostra e deixa apagar os pontos; quem salva é EntregaPanel.
import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";

const CORES = ["#4a2c1d", "#c2410c", "#0f766e", "#7c1c1c", "#1d4ed8", "#a16207"];

export interface ZonaExibicao {
  nome: string;
  pontos: [number, number][];
  ativa?: boolean;
}

export function MapaZonas({
  zonas,
  centro,
  desenhando,
  pontosAtuais,
  onMudarPontos,
}: {
  zonas: ZonaExibicao[];
  centro: { lat: number; lng: number } | null;
  /** índice da zona sendo desenhada/editada agora, ou null se nenhuma */
  desenhando: number | null;
  pontosAtuais: [number, number][];
  onMudarPontos: (pontos: [number, number][]) => void;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const camada = useRef<L.LayerGroup | null>(null);
  const aoClicar = useRef(onMudarPontos);
  const estado = useRef({ desenhando, pontosAtuais });
  useEffect(() => {
    aoClicar.current = onMudarPontos;
    estado.current = { desenhando, pontosAtuais };
  });

  useEffect(() => {
    const m = L.map(caixa.current!, { zoomControl: false }).setView(centro ? [centro.lat, centro.lng] : [-15.8, -47.9], centro ? 14 : 4);
    L.control.zoom({ position: "topright" }).addTo(m);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      referrerPolicy: "strict-origin",
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    camada.current = L.layerGroup().addTo(m);
    mapa.current = m;
    m.on("click", (e: L.LeafletMouseEvent) => {
      const { desenhando: d, pontosAtuais: p } = estado.current;
      if (d === null) return;
      aoClicar.current([...p, [e.latlng.lat, e.latlng.lng]]);
    });
    const obs = new ResizeObserver(() => m.invalidateSize());
    obs.observe(caixa.current!);
    return () => {
      obs.disconnect();
      m.remove();
      mapa.current = null;
      camada.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // recentra se a localização da loja só chegar depois (primeiro carregamento)
  const centrado = useRef(false);
  useEffect(() => {
    if (centro && !centrado.current && mapa.current) {
      centrado.current = true;
      mapa.current.setView([centro.lat, centro.lng], 14);
    }
  }, [centro]);

  useEffect(() => {
    const m = mapa.current;
    const g = camada.current;
    if (!m || !g) return;
    g.clearLayers();
    zonas.forEach((z, i) => {
      if (desenhando === i) return; // essa some; o rascunho abaixo a substitui
      const cor = CORES[i % CORES.length];
      L.polygon(z.pontos, { color: cor, weight: 2, fillOpacity: z.ativa === false ? 0.05 : 0.18, dashArray: z.ativa === false ? "4 4" : undefined })
        .bindTooltip(z.nome, { permanent: true, direction: "center", className: "mv-tooltip-zona" })
        .addTo(g);
    });
    if (desenhando !== null) {
      const cor = CORES[desenhando % CORES.length];
      pontosAtuais.forEach((p) => L.circleMarker(p, { radius: 5, color: cor, fillColor: cor, fillOpacity: 1 }).addTo(g));
      if (pontosAtuais.length >= 2) L.polyline(pontosAtuais, { color: cor, weight: 2, dashArray: "6 6" }).addTo(g);
      if (pontosAtuais.length >= 3) L.polygon(pontosAtuais, { color: cor, weight: 2, fillOpacity: 0.12 }).addTo(g);
    }
  }, [zonas, desenhando, pontosAtuais]);

  return <div ref={caixa} className="mv-mapa h-[360px] w-full overflow-hidden rounded-lg" role="region" aria-label="Mapa das áreas de entrega" />;
}

/** Botão "Desfazer último ponto", só aparece desenhando. Fora do mapa pra não brigar com o clique. */
export function DesfazerPonto({ pontos, onMudar }: { pontos: [number, number][]; onMudar: (p: [number, number][]) => void }) {
  if (!pontos.length) return null;
  return (
    <Button type="button" variant="outline" size="sm" onClick={() => onMudar(pontos.slice(0, -1))}>
      <Undo2 /> Desfazer último ponto
    </Button>
  );
}
