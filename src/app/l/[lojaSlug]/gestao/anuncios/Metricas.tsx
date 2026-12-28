"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/shadcn/button";
import type { Situacao } from "@/lib/ads/campanha";
import { indices, type Metricas as Dados, type Totais } from "@/lib/ads/metricas";
import { formatMoney } from "@/lib/format";
import { api, cartao } from "./tipos";

export type Numeros = Dados & { falhas: string[]; alcance: Record<string, number>; situacoes: Record<string, Situacao> };
export interface Consulta {
  dados: Numeros | null;
  erro: string | null;
}

const PERIODOS = [7, 30, 90];
export const inteiro = (n: number) => n.toLocaleString("pt-BR");
export const dinheiro = (n: number | null) => (n === null ? "—" : formatMoney(n));
export const porcento = (n: number | null) => (n === null ? "—" : n.toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 2 }));
const diaCurto = (dia: string) => `${dia.slice(8)}/${dia.slice(5, 7)}`;
// sem base de cálculo não há o que dizer embaixo do número
const por = (n: number | null, sufixo: string) => (n === null ? null : `${formatMoney(n)} ${sufixo}`);

const QUADROS: { chave: keyof Totais; rotulo: string; valor: (n: number) => string; detalhe: (t: Totais) => string | null }[] = [
  { chave: "gasto", rotulo: "Gasto", valor: formatMoney, detalhe: (t) => `${inteiro(t.exibicoes)} exibições` },
  { chave: "cliques", rotulo: "Cliques", valor: inteiro, detalhe: (t) => por(indices(t).cpc, "por clique") },
  { chave: "pedidos", rotulo: "Pedidos", valor: inteiro, detalhe: (t) => por(indices(t).porPedido, "por pedido") },
  { chave: "vendas", rotulo: "Vendas", valor: formatMoney, detalhe: (t) => por(indices(t).retorno, "por R$ 1 gasto") },
];

export function useMetricas(lojaId: string, periodo: number, chave: string, campanhaId?: string): Consulta {
  const [resposta, setResposta] = useState<(Consulta & { chave: string }) | null>(null);
  const atual = `${periodo}:${campanhaId ?? ""}:${chave}`;

  useEffect(() => {
    let vale = true;
    api<Numeros>("/api/anuncios", { lojaId, acao: "metricas", dias: periodo, campanhaId })
      .then((dados) => vale && setResposta({ chave: atual, dados, erro: null }))
      .catch((e: Error) => vale && setResposta({ chave: atual, dados: null, erro: e.message }));
    return () => {
      vale = false;
    };
  }, [lojaId, periodo, campanhaId, atual]);

  // resposta de outro período ou campanha não aparece como se fosse desta
  return resposta?.chave === atual ? resposta : { dados: null, erro: null };
}

export function PainelMetricas({ dados, erro, periodo, onPeriodo }: Consulta & { periodo: number; onPeriodo: (dias: number) => void }) {
  const [metrica, setMetrica] = useState<keyof Totais>("gasto");
  const escolhido = QUADROS.find((q) => q.chave === metrica)!;

  return (
    <section className={cartao} aria-busy={!dados && !erro}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-bold">Desempenho</h2>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Período">
          {PERIODOS.map((d) => (
            <Button key={d} className="h-11 tabular-nums" variant={d === periodo ? "default" : "outline"} aria-pressed={d === periodo} onClick={() => onPeriodo(d)}>
              {d} dias
            </Button>
          ))}
        </div>
      </div>
      {erro && <p role="alert" className="text-sm font-semibold text-admin-destructive">{erro}</p>}
      {!dados && !erro && <p className="text-sm">Carregando...</p>}
      {dados && (
        <>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4" role="group" aria-label="Métrica do gráfico">
            {QUADROS.map((q) => (
              <button key={q.chave} type="button" aria-pressed={q.chave === metrica} onClick={() => setMetrica(q.chave)}
                className={`min-w-0 rounded-2xl border p-4 text-left ${q.chave === metrica ? "border-admin-primary bg-admin-secondary ring-1 ring-admin-primary" : "border-admin-border"}`}>
                <span className="block text-xs font-bold">{q.rotulo}</span>
                <span className="block whitespace-nowrap text-lg font-bold tabular-nums sm:text-2xl">{q.valor(dados.total[q.chave])}</span>
                <span className="block text-xs tabular-nums">{q.detalhe(dados.total)}</span>
              </button>
            ))}
          </div>
          <div className="h-56" role="img" aria-label={`${escolhido.rotulo} por dia`}>
            <ResponsiveContainer debounce={200}>
              <BarChart data={dados.serie} margin={{ left: -16, right: 4 }}>
                <CartesianGrid vertical={false} stroke="var(--admin-border)" />
                <XAxis dataKey="dia" tickFormatter={diaCurto} tickLine={false} axisLine={false} fontSize={12} minTickGap={16} />
                <YAxis tickLine={false} axisLine={false} fontSize={12} allowDecimals={false} />
                <Tooltip cursor={{ fill: "var(--admin-muted)" }} labelFormatter={(d) => diaCurto(String(d))} formatter={(v) => [escolhido.valor(Number(v)), escolhido.rotulo]} contentStyle={{ borderRadius: 6, border: "1px solid var(--admin-border)", fontSize: 12 }} />
                <Bar dataKey={metrica} fill="var(--admin-primary)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </section>
  );
}
