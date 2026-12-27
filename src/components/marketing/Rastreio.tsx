// Desenho do acompanhamento da entrega: o entregador anda no mapa até a casa do cliente.
// Dados de exemplo. Três voltas e para; com movimento reduzido fica parado.
import { Bike, Check, House, Store } from "lucide-react";
import { cn } from "@/lib/cn";

const ROTA = "M70 330 H190 Q205 330 205 315 V215 Q205 200 220 200 H390 Q405 200 405 185 V95 Q405 80 420 80 H520";
const etapas = ["Recebido", "Preparando", "Saiu para entrega", "Entregue"];

function Entregador() {
  return (
    <>
      <circle r={26} className="fill-navy stroke-white" strokeWidth={5} />
      <Bike x={-15} y={-15} width={30} height={30} className="text-white" />
    </>
  );
}

export function Rastreio() {
  return (
    <figure aria-label="Exemplo: o entregador a caminho, visto pelo cliente no mapa" className="overflow-hidden rounded-3xl border border-admin-border bg-admin-card text-admin-foreground shadow-site">
      <svg viewBox="0 0 590 400" aria-hidden className="block w-full bg-coluna">
        {/* quadras e ruas */}
        {[[20, 20], [225, 20], [430, 130], [20, 130], [225, 240], [430, 260], [20, 360]].map(([x, y]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width={160} height={y === 20 || y === 360 ? 40 : 80} rx={14} className="fill-palco-2/70" />
        ))}
        <path d={ROTA} fill="none" strokeWidth={22} strokeLinecap="round" className="stroke-white" />
        <path d={ROTA} fill="none" strokeWidth={8} strokeLinecap="round" className="stroke-mostarda" />
        <g transform="translate(70 330)">
          <circle r={24} className="fill-mostarda stroke-white" strokeWidth={5} />
          <Store x={-13} y={-13} width={26} height={26} className="text-navy" />
        </g>
        <g transform="translate(520 80)">
          <circle r={24} className="fill-mostarda stroke-white" strokeWidth={5} />
          <House x={-13} y={-13} width={26} height={26} className="text-navy" />
        </g>
        <g className="motion-reduce:hidden">
          <Entregador />
          <animateMotion dur="9s" repeatCount="3" fill="freeze" path={ROTA} keyPoints="0;0.92" keyTimes="0;1" calcMode="linear" />
        </g>
        <g transform="translate(405 150)" className="hidden motion-reduce:block">
          <Entregador />
        </g>
      </svg>
      <figcaption className="p-5 sm:p-6">
        <p className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-lg font-extrabold">Seu pedido saiu para entrega</span>
          <span className="font-extrabold">Chega em 8 min</span>
        </p>
        <ol className="mt-4 grid grid-cols-4 gap-1.5">
          {etapas.map((e, i) => (
            <li key={e} className="text-center text-xs leading-4 font-semibold">
              <span className={cn("mb-2 block h-2 rounded-full", i < 3 ? "bg-mostarda" : "bg-admin-border")} />
              {i < 2 && <Check aria-hidden className="mr-1 inline size-3" />}
              {e}
            </li>
          ))}
        </ol>
      </figcaption>
    </figure>
  );
}
