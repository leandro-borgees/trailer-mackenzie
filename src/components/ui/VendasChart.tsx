"use client";

import { useState } from "react";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { VendaDoDia } from "@/lib/data/dashboard";

const LARGURA = 350;
const ALTURA_BARRAS = 100;
const ALTURA_TOTAL = 132;
const LARGURA_BARRA = 28;

export function VendasChart({ dados }: { dados: VendaDoDia[] }) {
  const [selecionado, setSelecionado] = useState<number | null>(null);
  const hojeStr = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

  const max = Math.max(1, ...dados.map((d) => d.total));
  const passo = LARGURA / dados.length;

  return (
    <div className="rounded-2xl border-[1.5px] border-line p-4">
      <div className="mb-1 text-[0.95rem] font-extrabold">Vendas — últimos 7 dias</div>
      <div className="mb-3 text-[0.78rem] text-ink-soft">
        Total: {formatMoney(dados.reduce((s, d) => s + d.total, 0))}
      </div>

      <svg
        viewBox={`0 0 ${LARGURA} ${ALTURA_TOTAL}`}
        className="w-full touch-manipulation overflow-visible"
        role="img"
        aria-label="Gráfico de vendas dos últimos 7 dias"
      >
        <line x1={0} y1={ALTURA_BARRAS} x2={LARGURA} y2={ALTURA_BARRAS} stroke="var(--color-line)" strokeWidth={1} />

        {dados.map((d, i) => {
          const cx = passo * i + passo / 2;
          const alturaBarra = d.total > 0 ? Math.max(4, (d.total / max) * (ALTURA_BARRAS - 8)) : 2;
          const y = ALTURA_BARRAS - alturaBarra;
          const ehHoje = d.data === hojeStr;
          const ativo = selecionado === i;

          return (
            <g
              key={d.data}
              onClick={() => setSelecionado(ativo ? null : i)}
              className="cursor-pointer"
              tabIndex={0}
              role="button"
              aria-label={`${d.dia}: ${formatMoney(d.total)}`}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") setSelecionado(ativo ? null : i);
              }}
            >
              {/* hit target maior que a barra, mais fácil de tocar */}
              <rect x={cx - passo / 2} y={0} width={passo} height={ALTURA_TOTAL} fill="transparent" />
              <rect
                x={cx - LARGURA_BARRA / 2}
                y={y}
                width={LARGURA_BARRA}
                height={alturaBarra}
                rx={4}
                className={cn(ativo ? "fill-orange-deep" : "fill-orange")}
              />
              <text
                x={cx}
                y={ALTURA_BARRAS + 18}
                textAnchor="middle"
                className={cn(
                  "text-[9px]",
                  ehHoje ? "fill-dark font-bold" : "fill-ink-soft",
                )}
              >
                {d.dia}
              </text>

              {ativo && (
                <g>
                  <rect
                    x={Math.min(Math.max(cx - 34, 0), LARGURA - 68)}
                    y={Math.max(y - 22, 0)}
                    width={68}
                    height={18}
                    rx={5}
                    className="fill-dark"
                  />
                  <text
                    x={Math.min(Math.max(cx, 34), LARGURA - 34)}
                    y={Math.max(y - 9, 13)}
                    textAnchor="middle"
                    className="fill-white text-[9px] font-bold"
                  >
                    {formatMoney(d.total)}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
