"use client";

/* eslint-disable @next/next/no-img-element */
import { ArrowLeft, Lightbulb, Megaphone } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/shadcn/button";
import { CANAIS, dicas, FORMATOS, OBJETIVOS, SITUACOES, totalDaCampanha, type Situacao } from "@/lib/ads/campanha";
import { indices } from "@/lib/ads/metricas";
import { formatMoney } from "@/lib/format";
import { dinheiro, inteiro, PainelMetricas, porcento, type Consulta } from "./Metricas";
import { cartao, type Campanha } from "./tipos";

const COR: Record<Situacao, string> = {
  ativa: "bg-admin-primary text-admin-primary-foreground",
  analise: "bg-admin-secondary",
  pausada: "bg-admin-muted",
  encerrada: "bg-admin-muted",
  reprovada: "bg-admin-destructive text-admin-primary-foreground",
  problema: "bg-admin-destructive text-admin-primary-foreground",
};

// enquanto a Meta não responde, vale o que a gente sabe
const situacaoDe = (c: Campanha, consulta: Consulta): Situacao => consulta.dados?.situacoes[c.id] ?? (c.ativa ? "ativa" : "pausada");

function Selo({ s }: { s: Situacao }) {
  return <span className={`rounded-full px-3 py-1 text-xs font-bold ${COR[s]}`}>{SITUACOES[s]}</span>;
}

function Capa({ c, className }: { c: Campanha; className: string }) {
  return c.config?.imagem ? (
    <img src={c.config.imagem} alt="" className={`${className} rounded-xl object-cover`} />
  ) : (
    <span className={`${className} flex items-center justify-center rounded-xl bg-admin-secondary`}><Megaphone className="size-6" aria-hidden="true" /></span>
  );
}

const resumo = (c: Campanha) => `${c.config ? `${OBJETIVOS[c.config.objetivo]} · ${CANAIS[c.config.canais]}` : "Campanha antiga"} · até ${formatMoney(totalDaCampanha(c))} em ${c.dias} dias`;

interface ListaProps {
  campanhas: Campanha[];
  consulta: Consulta;
  periodo: number;
  onPeriodo: (d: number) => void;
  onAbrir: (id: string) => void;
  acao: (c: Campanha, s: Situacao) => ReactNode;
}

export function ListaCampanhas({ campanhas, consulta, periodo, onPeriodo, onAbrir, acao }: ListaProps) {
  const { dados } = consulta;
  return (
    <>
      <PainelMetricas {...consulta} periodo={periodo} onPeriodo={onPeriodo} />
      <section className={cartao}>
        <h2 className="font-bold">Campanhas</h2>
        <ul className="divide-y divide-admin-border">
          {campanhas.map((c) => {
            const t = dados?.porAnuncio[c.id];
            const semMeta = dados?.falhas.includes(c.id);
            const numeros = [
              ["Gasto", t && !semMeta ? formatMoney(t.gasto) : "—"],
              ["Cliques", t && !semMeta ? inteiro(t.cliques) : "—"],
              ["Pedidos", t ? inteiro(t.pedidos) : "—"],
              ["Vendas", t ? formatMoney(t.vendas) : "—"],
            ];
            return (
              <li key={c.id} className="grid gap-3 py-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.6fr)_auto] lg:items-center">
                <button type="button" onClick={() => onAbrir(c.id)} className="flex min-w-0 items-center gap-3 text-left">
                  <Capa c={c} className="size-16 shrink-0" />
                  <span className="min-w-0 space-y-1">
                    <span className="block truncate font-bold underline-offset-4 hover:underline">{c.nome}</span>
                    <span className="block text-xs">{resumo(c)}</span>
                    <Selo s={situacaoDe(c, consulta)} />
                  </span>
                </button>
                <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {numeros.map(([a, b]) => <div key={a}><dt className="text-xs">{a}</dt><dd className="font-bold tabular-nums">{b}</dd></div>)}
                </dl>
                <div className="flex gap-2 lg:w-60 lg:justify-end">
                  <Button className="h-11" variant="outline" onClick={() => onAbrir(c.id)}>Ver métricas</Button>
                  {acao(c, situacaoDe(c, consulta))}
                </div>
              </li>
            );
          })}
        </ul>
        <p className="text-xs">Pedidos feitos no site em até 7 dias depois do toque no anúncio.</p>
      </section>
    </>
  );
}

interface DetalheProps {
  c: Campanha;
  consulta: Consulta;
  periodo: number;
  onPeriodo: (d: number) => void;
  onVoltar: () => void;
  acao: (c: Campanha, s: Situacao) => ReactNode;
}

export function DetalheCampanha({ c, consulta, periodo, onPeriodo, onVoltar, acao }: DetalheProps) {
  const { dados } = consulta;
  const s = situacaoDe(c, consulta);
  const semMeta = dados?.falhas.includes(c.id);
  const t = dados && !semMeta ? dados.porAnuncio[c.id] : undefined;
  const caminho = t
    ? ([["Exibições", t.exibicoes], ["Pessoas alcançadas", dados!.alcance[c.id] ?? 0], ["Cliques", t.cliques], ["Pedidos", t.pedidos]] as const)
    : [];
  const maior = Math.max(1, ...caminho.map(([, v]) => v));

  return (
    <div className="space-y-4">
      <Button className="h-11" variant="outline" onClick={onVoltar}><ArrowLeft className="size-4" /> Campanhas</Button>
      <section className={cartao}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Capa c={c} className="size-20 shrink-0" />
            <div className="min-w-0 space-y-1">
              <h2 className="text-lg font-bold">{c.nome}</h2>
              <p className="text-xs">{resumo(c)}</p>
              {c.config && <p className="text-xs">{c.config.idadeMin} a {c.config.idadeMax} anos · {c.config.raioKm} km · {c.config.formatos.map((f) => FORMATOS[f]).join(", ")}</p>}
              <Selo s={s} />
            </div>
          </div>
          {acao(c, s)}
        </div>
      </section>

      {c.config?.objetivo === "whatsapp" && <p className="text-sm font-semibold">Pedidos feitos pelo WhatsApp ainda não entram na conta.</p>}
      {semMeta && <p className="text-sm font-semibold">Esta campanha não está nesta conta de anúncios.</p>}
      <PainelMetricas {...consulta} periodo={periodo} onPeriodo={onPeriodo} />

      {t && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className={cartao}>
            <h3 className="font-bold">Caminho até o pedido</h3>
            <ul className="space-y-3">
              {caminho.map(([nome, v]) => (
                <li key={nome} className="space-y-1">
                  <p className="flex justify-between text-sm"><span>{nome}</span><span className="font-bold tabular-nums">{inteiro(v)}</span></p>
                  <span className="block h-2 rounded-full bg-admin-muted"><span className="block h-2 rounded-full bg-admin-primary" style={{ width: `${(v / maior) * 100}%` }} /></span>
                </li>
              ))}
            </ul>
            <dl className="grid grid-cols-3 gap-2">
              {([["CTR", porcento(indices(t).ctr)], ["CPC médio", dinheiro(indices(t).cpc)], ["Custo por pedido", dinheiro(indices(t).porPedido)]] as const).map(([a, b]) => (
                <div key={a}><dt className="text-xs">{a}</dt><dd className="font-bold tabular-nums">{b}</dd></div>
              ))}
            </dl>
          </section>
          <section className={cartao}>
            <h3 className="flex items-center gap-2 font-bold"><Lightbulb className="size-4" /> O que ajustar</h3>
            <ul className="space-y-3 text-sm">
              {dicas(t, c.config?.objetivo).map((d) => <li key={d} className="rounded-xl bg-admin-secondary p-3">{d}</li>)}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
