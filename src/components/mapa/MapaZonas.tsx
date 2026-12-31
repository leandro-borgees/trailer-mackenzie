"use client";

// Editor de áreas de entrega desenhadas no mapa (polígono por clique), parecido com o do
// Portal do Parceiro do iFood. Desenha, arrasta ponto pra ajustar, clica no ponto pra apagar
// (do meio inclusive) e busca endereço pra se achar no mapa; quem salva é EntregaPanel.
import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Loader2, Search, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";

const CORES = ["#4a2c1d", "#c2410c", "#0f766e", "#7c1c1c", "#1d4ed8", "#a16207"];

export interface ZonaExibicao {
  nome: string;
  pontos: [number, number][];
  ativa?: boolean;
}

const iconePonto = (cor: string) =>
  L.divIcon({
    className: "mv-ponto-zona",
    html: `<span style="display:block;width:14px;height:14px;border-radius:999px;background:${cor};border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.25);cursor:grab"></span>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  });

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
      const linha = pontosAtuais.length >= 2 ? L.polyline(pontosAtuais, { color: cor, weight: 2, dashArray: "6 6" }).addTo(g) : null;
      const area = pontosAtuais.length >= 3 ? L.polygon(pontosAtuais, { color: cor, weight: 2, fillOpacity: 0.12 }).addTo(g) : null;
      // pontos arrastáveis (ajustar) e clicáveis (apagar, até do meio); durante o arraste só mexe no
      // desenho (polígono/linha), sem mexer no estado do React — senão o re-render recria os
      // marcadores no meio do gesto e corta o arraste. O estado só muda ao soltar (dragend).
      pontosAtuais.forEach((p, i) => {
        const marcador = L.marker(p, { icon: iconePonto(cor), draggable: true, autoPan: true }).addTo(g);
        marcador.on("drag", (ev) => {
          const ll = (ev.target as L.Marker).getLatLng();
          const { pontosAtuais: atual } = estado.current;
          const pontosNovos = atual.map((pt, j) => (j === i ? ([ll.lat, ll.lng] as [number, number]) : pt));
          linha?.setLatLngs(pontosNovos);
          area?.setLatLngs(pontosNovos);
        });
        marcador.on("dragend", (ev) => {
          const ll = (ev.target as L.Marker).getLatLng();
          const { pontosAtuais: atual } = estado.current;
          aoClicar.current(atual.map((pt, j) => (j === i ? ([ll.lat, ll.lng] as [number, number]) : pt)));
        });
        marcador.on("click", (ev) => {
          L.DomEvent.stop(ev);
          const { pontosAtuais: atual } = estado.current;
          aoClicar.current(atual.filter((_, j) => j !== i));
        });
      });
    }
  }, [zonas, desenhando, pontosAtuais]);

  return (
    <div className="space-y-2">
      {desenhando !== null && <BuscaEndereco onAchar={(lat, lng) => mapa.current?.setView([lat, lng], 16)} />}
      <div ref={caixa} className="mv-mapa h-[360px] w-full overflow-hidden rounded-lg" role="region" aria-label="Mapa das áreas de entrega" />
      {desenhando !== null && (
        <p className="text-xs text-muted-foreground">Arraste um ponto pra ajustar; clique num ponto pra apagar (dá pra apagar do meio).</p>
      )}
    </div>
  );
}

/** Caixa de busca por endereço, só pra centralizar o mapa (não adiciona ponto nem salva nada). */
function BuscaEndereco({ onAchar }: { onAchar: (lat: number, lng: number) => void }) {
  const [texto, setTexto] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function buscar() {
    if (texto.trim().length < 3) return;
    setBuscando(true);
    setErro(null);
    try {
      const r = await fetch(`/api/entrega/buscar-endereco?q=${encodeURIComponent(texto.trim())}`);
      const j = (await r.json()) as { resultados: { lat: number; lng: number; nome: string }[] };
      const achou = j.resultados[0];
      if (achou) onAchar(achou.lat, achou.lng);
      else setErro("Nenhum lugar encontrado com esse endereço.");
    } catch {
      setErro("Não deu pra buscar agora.");
    } finally {
      setBuscando(false);
    }
  }

  return (
    <div className="flex gap-2">
      <Input
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            buscar();
          }
        }}
        placeholder="Buscar endereço ou bairro no mapa…"
        className="h-9"
      />
      <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={buscar} disabled={buscando}>
        {buscando ? <Loader2 className="animate-spin" /> : <Search />}
        Buscar
      </Button>
      {erro && <span className="self-center text-xs text-destructive">{erro}</span>}
    </div>
  );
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
