"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/shadcn/button";
import { indices, type Metricas as Dados, type Totais } from "@/lib/ads/metricas";
import { formatMoney } from "@/lib/format";

export interface Campanha {
  id: string;
  nome: string;
  orcamento_dia: number;
  dias: number;
  ativa: boolean;
}

const PERIODOS = [7, 30, 90];
const inteiro = (n: number) => n.toLocaleString("pt-BR");
const dinheiro = (n: number | null) => (n === null ? "—" : formatMoney(n));
const porcento = (n: number | null) => (n === null ? "—" : n.toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 2 }));
const diaCurto = (dia: string) => `${dia.slice(8)}/${dia.slice(5, 7)}`;
const teto = (c: Campanha) => formatMoney((Math.round(c.orcamento_dia * 100) * c.dias) / 100);
// sem base de cálculo não há o que dizer embaixo do número
const por = (n: number | null, sufixo: string) => (n === null ? null : `${formatMoney(n)} ${sufixo}`);

const QUADROS: { chave: keyof Totais; rotulo: string; valor: (n: number) => string; detalhe: (t: Totais) => string | null }[] = [
  { chave: "gasto", rotulo: "Gasto", valor: formatMoney, detalhe: (t) => `${inteiro(t.exibicoes)} exibições` },
  { chave: "cliques", rotulo: "Cliques", valor: inteiro, detalhe: (t) => por(indices(t).cpc, "por clique") },
  { chave: "pedidos", rotulo: "Pedidos", valor: inteiro, detalhe: (t) => por(indices(t).porPedido, "por pedido") },
  { chave: "vendas", rotulo: "Vendas", valor: formatMoney, detalhe: (t) => por(indices(t).retorno, "por R$ 1 gasto") },
];

// daMeta: some quando a Meta não responde; pedidos e vendas são do nosso banco
const COLUNAS: { nome: string; valor: (t: Totais) => string; daMeta?: boolean; noCartao?: boolean }[] = [
  { nome: "Gasto", valor: (t) => formatMoney(t.gasto), daMeta: true, noCartao: true },
  { nome: "Exibições", valor: (t) => inteiro(t.exibicoes), daMeta: true },
  { nome: "Cliques", valor: (t) => inteiro(t.cliques), daMeta: true, noCartao: true },
  { nome: "CTR", valor: (t) => porcento(indices(t).ctr), daMeta: true },
  { nome: "CPC médio", valor: (t) => dinheiro(indices(t).cpc), daMeta: true },
  { nome: "Pedidos", valor: (t) => inteiro(t.pedidos), noCartao: true },
  { nome: "Custo por pedido", valor: (t) => dinheiro(indices(t).porPedido), daMeta: true },
  { nome: "Vendas", valor: (t) => formatMoney(t.vendas), noCartao: true },
];

const cartao = "space-y-4 rounded-2xl border border-admin-border bg-admin-card p-5";

interface PainelProps {
  dados: (Dados & { falhas?: string[] }) | null;
  podeCriar?: boolean;
  erro: string | null;
  periodo: number;
  onPeriodo: (dias: number) => void;
  campanhas: Campanha[];
  acao: (c: Campanha) => ReactNode;
}

export function PainelMetricas({ dados, erro, periodo, onPeriodo, campanhas, acao, podeCriar }: PainelProps) {
  const [metrica, setMetrica] = useState<keyof Totais>("gasto");
  const escolhido = QUADROS.find((q) => q.chave === metrica)!;
  const falhou = (id: string) => dados?.falhas?.includes(id) ?? false;
  const semResposta = campanhas.filter((c) => falhou(c.id)).map((c) => c.nome);
  const celula = (c: Campanha, col: (typeof COLUNAS)[number]) => {
    const t = dados?.porAnuncio[c.id];
    return !t || (col.daMeta && falhou(c.id)) ? "—" : col.valor(t);
  };
  const situacao = (c: Campanha) => `${c.ativa ? "Ativo" : "Pausado"} · até ${teto(c)}`;

  return (
    <>
      <section className={cartao} aria-busy={!dados && !erro}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold">Desempenho</h2>
          {podeCriar && (
            <Button asChild className="h-11">
              <a href="#novo-anuncio">Novo anúncio</a>
            </Button>
          )}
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
            {semResposta.length > 0 && <p className="text-sm font-semibold">Fora desta conta de anúncios: {semResposta.join(", ")}. Gasto e cliques não aparecem.</p>}
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4" role="group" aria-label="Métrica do gráfico">
              {QUADROS.map((q) => (
                <button key={q.chave} type="button" aria-pressed={q.chave === metrica} onClick={() => setMetrica(q.chave)}
                  className={`min-w-0 rounded-xl border p-3 text-left ${q.chave === metrica ? "border-admin-primary bg-admin-secondary" : "border-admin-border"}`}>
                  <span className="block text-xs font-bold">{q.rotulo}</span>
                  <span className="block text-xl font-bold tabular-nums">{q.valor(dados.total[q.chave])}</span>
                  <span className="block text-xs tabular-nums">{q.detalhe(dados.total)}</span>
                </button>
              ))}
            </div>
            <div className="h-52" role="img" aria-label={`${escolhido.rotulo} por dia`}>
              <ResponsiveContainer debounce={200}>
                <BarChart data={dados.serie} margin={{ left: -16, right: 4 }}>
                  <CartesianGrid vertical={false} stroke="var(--admin-border)" />
                  <XAxis dataKey="dia" tickFormatter={diaCurto} tickLine={false} axisLine={false} fontSize={12} minTickGap={16} />
                  <YAxis tickLine={false} axisLine={false} fontSize={12} allowDecimals={false} />
                  <Tooltip
                    cursor={{ fill: "var(--admin-muted)" }}
                    labelFormatter={(d) => diaCurto(String(d))}
                    formatter={(v) => [escolhido.valor(Number(v)), escolhido.rotulo]}
                    contentStyle={{ borderRadius: 6, border: "1px solid var(--admin-border)", fontSize: 12 }}
                  />
                  <Bar dataKey={metrica} fill="var(--admin-primary)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </section>

      <section className={cartao}>
        <h2 className="font-bold">Anúncios</h2>
        <ul className="space-y-3 md:hidden">
          {campanhas.map((c) => (
            <li key={c.id} className="space-y-3 border-b border-admin-border pb-3 last:border-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold">{c.nome}</p>
                  <p className="text-xs tabular-nums">{situacao(c)}</p>
                </div>
                {acao(c)}
              </div>
              <dl className="grid grid-cols-2 gap-2">
                {COLUNAS.filter((col) => col.noCartao).map((col) => (
                  <div key={col.nome}><dt className="text-xs">{col.nome}</dt><dd className="font-bold tabular-nums">{celula(c, col)}</dd></div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="border-b border-admin-border text-xs">
                <th scope="col" className="sticky left-0 bg-admin-card py-2 pr-3 text-left">Anúncio</th>
                {COLUNAS.map((col) => <th key={col.nome} scope="col" className="whitespace-nowrap px-3 py-2 text-right">{col.nome}</th>)}
              </tr>
            </thead>
            <tbody>
              {campanhas.map((c) => (
                <tr key={c.id} className="border-b border-admin-border">
                  <th scope="row" className="sticky left-0 bg-admin-card py-3 pr-3 text-left align-top">
                    <span className="block w-36 font-bold">{c.nome}</span>
                    <span className="mb-2 block text-xs font-normal">{situacao(c)}</span>
                    {acao(c)}
                  </th>
                  {COLUNAS.map((col) => <td key={col.nome} className="whitespace-nowrap px-3 py-3 text-right">{celula(c, col)}</td>)}
                </tr>
              ))}
              {dados && campanhas.length > 1 && (
                <tr className="font-bold">
                  <th scope="row" className="sticky left-0 bg-admin-card py-3 pr-3 text-left">Total</th>
                  {COLUNAS.map((col) => <td key={col.nome} className="whitespace-nowrap px-3 py-3 text-right">{col.valor(dados.total)}</td>)}
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="text-xs">Pedidos feitos no site em até 7 dias depois do toque no anúncio.</p>
      </section>
    </>
  );
}

export function Metricas({ lojaId, campanhas, acao, podeCriar }: { lojaId: string; campanhas: Campanha[]; acao: PainelProps["acao"]; podeCriar?: boolean }) {
  const [periodo, setPeriodo] = useState(30);
  const [resposta, setResposta] = useState<{ chave: string; dados: PainelProps["dados"]; erro: string | null } | null>(null);
  const chave = `${periodo}:${campanhas.map((c) => c.id + c.ativa).join()}`;

  useEffect(() => {
    let vale = true;
    fetch("/api/anuncios", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lojaId, acao: "metricas", dias: periodo }) })
      .then(async (r) => {
        const corpo = await r.json();
        if (vale) setResposta({ chave, dados: r.ok ? corpo : null, erro: r.ok ? null : corpo.error });
      })
      .catch(() => vale && setResposta({ chave, dados: null, erro: "Não deu pra carregar os números. Tente de novo." }));
    return () => {
      vale = false;
    };
  }, [lojaId, periodo, chave]);

  // resposta de outro período não aparece como se fosse deste
  const atual = resposta?.chave === chave ? resposta : null;
  return <PainelMetricas dados={atual?.dados ?? null} erro={atual?.erro ?? null} periodo={periodo} onPeriodo={setPeriodo} campanhas={campanhas} acao={acao} podeCriar={podeCriar} />;
}
