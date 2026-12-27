"use client";

// Mapa de verdade (OpenStreetMap) com um entregador de exemplo andando por um
// trajeto na região da Avenida Paulista. Três voltas e para; fora da tela ou com
// movimento reduzido fica parado. O mapa é só para ver: não prende a rolagem.
import { useEffect, useRef, useState } from "react";
import { Bike, House, Store } from "lucide-react";
import "leaflet/dist/leaflet.css";
import { Logo } from "./Vitrine";
import rota from "@/lib/marketing/rota-exemplo.json";

const VOLTA = 16_000;
const PONTOS = rota as [number, number][];
// distância acumulada, para o entregador andar em velocidade constante
const ACUMULADO = PONTOS.reduce<number[]>((a, p, i) => [...a, i ? a[i - 1] + Math.hypot(p[0] - PONTOS[i - 1][0], p[1] - PONTOS[i - 1][1]) : 0], []);

function posicao(t: number): [number, number] {
  const alvo = t * ACUMULADO[ACUMULADO.length - 1];
  const i = Math.max(1, ACUMULADO.findIndex((d) => d >= alvo));
  const k = (alvo - ACUMULADO[i - 1]) / (ACUMULADO[i] - ACUMULADO[i - 1] || 1);
  return [PONTOS[i - 1][0] + (PONTOS[i][0] - PONTOS[i - 1][0]) * k, PONTOS[i - 1][1] + (PONTOS[i][1] - PONTOS[i - 1][1]) * k];
}

export function Rastreio() {
  const caixa = useRef<HTMLDivElement>(null);
  const icones = useRef<HTMLDivElement>(null);
  const [minutos, setMinutos] = useState(8);

  useEffect(() => {
    const el = caixa.current!;
    let desfazer = () => {};
    let vivo = true;
    async function montar() {
      const L = (await import("leaflet")).default;
      if (!vivo) return;
      const mapa = L.map(el, { zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, touchZoom: false, boxZoom: false, keyboard: false, zoomSnap: 0.25 });
      mapa.attributionControl.setPrefix(false);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        referrerPolicy: "strict-origin",
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(mapa);
      const enquadrar = () => mapa.fitBounds(L.latLngBounds(PONTOS), { paddingTopLeft: [40, el.clientWidth < 340 ? 130 : 100], paddingBottomRight: [40, 105] });
      enquadrar();
      L.polyline(PONTOS, { color: "#ffffff", weight: 10, opacity: 0.95, interactive: false }).addTo(mapa);
      L.polyline(PONTOS, { color: "#20565b", weight: 5, interactive: false }).addTo(mapa);
      const desenhos = [...icones.current!.children].map((c) => c.outerHTML);
      const marca = (i: number, onde: [number, number], classe: string) =>
        L.marker(onde, { interactive: false, keyboard: false, zIndexOffset: i === 0 ? 1000 : 0, icon: L.divIcon({ className: `tf-pino ${classe}`, html: desenhos[i], iconSize: [46, 46], iconAnchor: [23, 23] }) }).addTo(mapa);
      marca(1, PONTOS[0], "tf-pino-ponto");
      marca(2, PONTOS[PONTOS.length - 1], "tf-pino-ponto");
      const moto = marca(0, posicao(0.35), "tf-pino-moto");

      const parado = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      let quadro = 0;
      let visivel = false;
      let andado = VOLTA * 0.1;
      let antes = 0;
      const passo = (agora: number) => {
        // voltando de outra aba o primeiro quadro não pula
        andado = Math.min(andado + (antes ? Math.min(agora - antes, 100) : 0), VOLTA * 3);
        antes = agora;
        const t = andado >= VOLTA * 3 ? 0.92 : (andado % VOLTA) / VOLTA;
        moto.setLatLng(posicao(t));
        setMinutos(Math.max(1, Math.round((1 - t) * 10)));
        if (visivel && andado < VOLTA * 3) quadro = requestAnimationFrame(passo);
      };
      const obs = new IntersectionObserver(([e]) => {
        visivel = e.isIntersecting;
        cancelAnimationFrame(quadro);
        antes = 0;
        if (visivel && !parado) quadro = requestAnimationFrame(passo);
      });
      obs.observe(el);
      const tamanho = new ResizeObserver(() => {
        mapa.invalidateSize();
        enquadrar();
      });
      tamanho.observe(el);
      desfazer = () => {
        cancelAnimationFrame(quadro);
        obs.disconnect();
        tamanho.disconnect();
        mapa.remove();
      };
    }
    // as imagens do mapa só são baixadas quando a seção está chegando
    const perto = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        perto.disconnect();
        montar();
      },
      { rootMargin: "500px" },
    );
    perto.observe(el);
    return () => {
      vivo = false;
      perto.disconnect();
      desfazer();
    };
  }, []);

  return (
    <figure aria-label="Exemplo: o entregador a caminho, visto pelo cliente no mapa" className="relative isolate overflow-hidden rounded-3xl border border-admin-border bg-coluna text-admin-foreground shadow-site">
      <div ref={icones} hidden>
        <Bike size={24} />
        <Store size={22} />
        <House size={22} />
      </div>
      <div ref={caixa} className="tf-mapa h-[440px] w-full sm:h-[520px]" />
      <p className="absolute top-3 right-3 left-3 z-[1000] mx-auto flex max-w-sm items-center gap-3 rounded-2xl bg-white p-3 text-sm leading-5 shadow-lg">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-rota-suave text-rota">
          <Bike aria-hidden className="size-5" />
        </span>
        <span>
          <b className="block">Seu pedido saiu para entrega</b>
          <span className="flex items-center gap-1.5">
            <Logo marca="whatsapp" escala={0.55} /> Aviso enviado no WhatsApp
          </span>
        </span>
      </p>
      <figcaption className="absolute right-3 bottom-7 left-3 z-[1000] mx-auto flex max-w-sm items-center justify-between gap-3 rounded-2xl bg-rota px-4 py-3 text-white shadow-lg">
        <span className="text-sm">Chega em aproximadamente</span>
        <span className="text-2xl font-extrabold whitespace-nowrap tabular-nums">{minutos} min</span>
      </figcaption>
    </figure>
  );
}
