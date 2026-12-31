"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Bike, CircleCheck, History, Maximize, Package, X } from "lucide-react";
import { Indicadores, PageHeader } from "@/components/admin/teifood/shared";
import { OrigemBadge } from "@/components/admin/teifood/origem-badge";
import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { Button } from "@/components/ui/shadcn/button";
import { MapaCliente, type PontoMapa } from "@/components/mapa/MapaCliente";
import { RastreioBotoes } from "../pedidos/RastreioBotoes";
import { estadoRastreio } from "@/lib/pedidos/expedicao";
import { nomeOrigem } from "@/lib/integracoes/origens";
import type { SituacaoEntrega } from "@/lib/entrega/central";
import type { PedidoAdmin } from "@/lib/types";
import { duracao, formatHora } from "@/lib/format";
import { cn } from "@/lib/cn";

export interface ItemEntrega {
  id: string;
  numero: string;
  cliente: string;
  telefone: string | null;
  origem: string;
  situacao: SituacaoEntrega;
  rotuloSituacao: string;
  modalidade: string;
  responsavel: string | null;
  prazo: number | null;
  atrasadaMin: number;
  destino: { lat: number; lng: number } | null;
  semPonto: boolean;
  entregador: { lat: number; lng: number; atualizado_em: string } | null;
  rota: [number, number][] | null;
  rastreioProprio: boolean;
  ocorrencias: string[];
  pedido: PedidoAdmin;
}

type Situacao = "" | SituacaoEntrega | "atrasada";
const campo = "h-11 min-w-0 rounded-lg border border-admin-border bg-admin-card px-3 text-sm font-bold";

const hora = (ms: number) => formatHora(new Date(ms).toISOString());
const quando = (e: ItemEntrega) => (e.atrasadaMin ? `Atrasada ${duracao(e.atrasadaMin)}` : e.prazo ? `Prometido ${hora(e.prazo)}` : "Sem prazo");

function gps(e: ItemEntrega, agora: number): string | null {
  if (e.situacao !== "rota" || !e.rastreioProprio) return null;
  const r = estadoRastreio(e.entregador?.atualizado_em, agora);
  return r.tipo === "aguardando" ? "GPS aguardando" : r.tipo === "antigo" ? `Sem sinal desde ${formatHora(r.quando)}` : `GPS às ${formatHora(r.quando)}`;
}

export function CentralEntregas({
  lojaSlug,
  itens,
  pontoLoja,
  agora,
  periodo,
  entregues,
  entreguesOntem,
  mediana,
  amostra,
  retiradas,
  csv,
}: {
  lojaSlug: string;
  itens: ItemEntrega[];
  pontoLoja: { lat: number; lng: number; nome: string } | null;
  agora: number;
  periodo: number;
  entregues: number;
  entreguesOntem: number | null;
  mediana: number | null;
  amostra: string;
  retiradas: { id: string; numero: string; cliente: string }[];
  csv: (string | number)[][];
}) {
  const [canal, setCanal] = useState("");
  const [situacao, setSituacao] = useState<Situacao>("");
  const [busca, setBusca] = useState("");
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [aba, setAba] = useState<"lista" | "mapa">("lista");
  const router = useRouter();
  const [maisFiltros, setMaisFiltros] = useState(false);
  const base = `/l/${lojaSlug}/gestao/pedidos`;

  const termo = busca.trim().toLowerCase();
  const visiveis = itens.filter(
    (e) =>
      (!canal || e.origem === canal) &&
      (!situacao || (situacao === "atrasada" ? e.atrasadaMin > 0 : e.situacao === situacao)) &&
      (!termo || `${e.numero} ${e.cliente} ${e.responsavel ?? ""}`.toLowerCase().includes(termo)),
  );
  const sel = visiveis.find((e) => e.id === escolhido) ?? null;
  const canais = [...new Set(itens.map((e) => e.origem))];

  const pontos: PontoMapa[] = [
    ...(pontoLoja ? [{ id: "loja", lat: pontoLoja.lat, lng: pontoLoja.lng, tipo: "loja" as const, rotulo: pontoLoja.nome }] : []),
    ...visiveis.flatMap((e) => {
      const apagado = !!sel && sel.id !== e.id;
      const nome = `${e.numero} · ${e.cliente}`;
      return [
        ...(e.destino ? [{ id: `d:${e.id}`, ...e.destino, tipo: apagado ? ("outro" as const) : ("destino" as const), rotulo: nome }] : []),
        ...(e.entregador ? [{ id: `m:${e.id}`, lat: e.entregador.lat, lng: e.entregador.lng, tipo: apagado ? ("outro" as const) : ("entregador" as const), rotulo: `Entregador de ${nome}` }] : []),
      ];
    }),
  ];

  const escolher = (id: string) => setEscolhido((atual) => (atual === id ? null : id));
  const contar = (f: (e: ItemEntrega) => boolean) => itens.filter(f).length;
  const filtrar = (s: Situacao) => () => setSituacao((atual) => (atual === s ? "" : s));
  const atrasadas = contar((e) => e.atrasadaMin > 0);
  const dif = entreguesOntem === null ? null : entregues - entreguesOntem;
  const nomePeriodo = periodo === 1 ? "hoje" : `em ${periodo} dias`;
  const filtros = [canal, situacao, periodo !== 1].filter(Boolean).length;
  const entregadores = [...new Set(itens.flatMap((e) => (e.responsavel ? [e.responsavel] : [])))].map((nome) => {
    const dele = itens.filter((e) => e.responsavel === nome);
    return { nome, total: dele.length, emRota: dele.filter((e) => e.situacao === "rota").length };
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Entregas"
       
        action={
          <div className="flex flex-wrap gap-2">
            <BaixarCsv nome="entregas" linhas={csv} />
            <Button asChild variant="outline">
              <Link href={`${base}/historico`}>
                <History /> Ver histórico
              </Link>
            </Button>
          </div>
        }
      />
      <div className="flex flex-wrap gap-2">
        <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pedido, cliente ou entregador" aria-label="Buscar entrega" className={`${campo} flex-1 sm:max-w-[560px]`} />
        <Button type="button" variant="outline" className="h-11" aria-expanded={maisFiltros} onClick={() => setMaisFiltros((v) => !v)}>
          Mais filtros{filtros ? ` (${filtros})` : ""}
        </Button>
      </div>
      <div hidden={!maisFiltros} className="grid gap-2 sm:grid-cols-3">
        <select value={canal} onChange={(e) => setCanal(e.target.value)} aria-label="Canal" className={campo}>
          <option value="">Todos os canais</option>
          {canais.map((c) => (
            <option key={c} value={c}>
              {nomeOrigem(c)}
            </option>
          ))}
        </select>
        <select value={situacao} onChange={(e) => setSituacao(e.target.value as Situacao)} aria-label="Situação" className={campo}>
          <option value="">Todas as situações</option>
          <option value="coleta">Aguardando coleta</option>
          <option value="rota">Em rota</option>
          <option value="atrasada">Atrasadas</option>
          <option value="preparo">Atrasadas no preparo</option>
        </select>
        <select value={periodo} onChange={(e) => router.replace(`?periodo=${e.target.value}`, { scroll: false })} aria-label="Período das entregas concluídas" className={campo}>
          <option value={1}>Concluídas: hoje</option>
          <option value={7}>Concluídas: 7 dias</option>
          <option value={30}>Concluídas: 30 dias</option>
        </select>
      </div>

      <Indicadores
        caixaAlta={false}
        itens={[
          { rotulo: "Aguardando coleta", valor: contar((e) => e.situacao === "coleta"), ativo: situacao === "coleta", onClick: filtrar("coleta") },
          { rotulo: "Em rota", valor: contar((e) => e.situacao === "rota"), ativo: situacao === "rota", onClick: filtrar("rota") },
          { rotulo: "Atrasadas", valor: atrasadas, detalhe: "já contadas nas outras", situacao: atrasadas ? "erro" : undefined, ativo: situacao === "atrasada", onClick: filtrar("atrasada") },
          { rotulo: `Entregues ${nomePeriodo}`, valor: entregues, detalhe: dif === null ? undefined : dif === 0 ? "igual a ontem, mesma hora" : `${dif > 0 ? "+" : ""}${dif} que ontem, mesma hora` },
          { rotulo: "Tempo mediano", valor: mediana === null ? "—" : `${mediana} min`, detalhe: amostra },
        ]}
      />

      <div className="flex gap-2 lg:hidden" role="tablist" aria-label="Lista ou mapa">
        {(["lista", "mapa"] as const).map((a) => (
          <button key={a} type="button" role="tab" aria-selected={aba === a} onClick={() => setAba(a)} className={cn("min-h-11 flex-1 rounded-lg border border-admin-border text-sm font-bold", aba === a ? "border-navy bg-destaque-suave text-navy" : "bg-admin-card")}>
            {a === "lista" ? `Lista (${visiveis.length})` : "Mapa"}
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:h-[max(30rem,calc(100dvh-27rem))] lg:grid-cols-[minmax(18rem,1fr)_2.1fr]">
        <div className={cn("min-h-0 flex-col gap-4 lg:flex", aba === "lista" ? "flex" : "hidden")}>
        <section aria-label="Entregas ativas" className="flex min-h-0 flex-1 flex-col rounded-mv border border-admin-border bg-admin-card shadow-(--mv-sombra)">
          <h2 className="px-4 pt-4 pb-2 text-lg font-bold text-titulo">Entregas de agora ({visiveis.length})</h2>
          {visiveis.length === 0 ? (
            <div className="p-4 text-sm text-admin-muted-foreground">
              {itens.length === 0 ? "Nenhuma entrega agora. Os pedidos de entrega aparecem aqui quando ficam prontos ou saem." : "Nada com esses filtros."}{" "}
              {itens.length > 0 && (
                <button type="button" className="min-h-11 font-bold underline" onClick={() => (setCanal(""), setSituacao(""), setBusca(""))}>
                  Limpar filtros
                </button>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-admin-border px-2 pb-2 lg:overflow-y-auto">
              {visiveis.map((e) => (
                <li key={e.id}>
                  <button
                    type="button"
                    aria-pressed={sel?.id === e.id}
                    onClick={() => (escolher(e.id), sel?.id !== e.id && setAba("mapa"))}
                    className={cn("w-full rounded-lg px-2 py-3 text-left transition-colors", sel?.id === e.id ? "bg-admin-muted ring-1 ring-navy" : "hover:bg-admin-muted")}
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0">
                        <span className="flex items-center gap-2 text-sm font-extrabold">
                          <OrigemBadge origem={e.origem} altura={16} limpo />
                          {e.numero} · {e.cliente}
                        </span>
                        <span className="block text-xs text-admin-muted-foreground">
                          {[e.responsavel ?? "Sem entregador", gps(e, agora), e.semPonto ? "sem ponto no mapa" : null].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span
                          className={cn(
                            "inline-block rounded-full px-2.5 py-1 text-xs font-bold",
                            e.atrasadaMin ? "bg-sit-erro-suave text-sit-erro" : e.situacao === "rota" ? "bg-admin-muted text-titulo" : "bg-destaque-suave text-titulo",
                          )}
                        >
                          {e.atrasadaMin ? "Atrasada" : e.situacao === "rota" ? "Em rota" : e.rotuloSituacao}
                        </span>
                        <span className={cn("mt-1 block text-xs", e.atrasadaMin ? "font-bold text-sit-erro" : "text-admin-muted-foreground")}>{e.atrasadaMin ? `há ${duracao(e.atrasadaMin)}` : quando(e)}</span>
                      </span>
                    </span>
                    {e.ocorrencias.length > 0 && (
                      <span className="mt-1 flex items-center gap-1 text-xs font-extrabold text-sit-erro">
                        <AlertTriangle className="size-3.5" /> {e.ocorrencias.join(", ")}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        {entregadores.length > 0 && (
          <section aria-label="Entregadores" className="shrink-0 rounded-mv border border-admin-border bg-admin-card px-4 py-3 shadow-(--mv-sombra)">
            <h2 className="text-lg font-bold text-titulo">Entregadores</h2>
            <ul className="divide-y divide-admin-border">
              {entregadores.map((m) => (
                <li key={m.nome} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0">
                    <b className="line-clamp-2 break-words">{m.nome}</b>
                    <span className="block text-xs text-admin-muted-foreground">{m.total === 1 ? "1 entrega agora" : `${m.total} entregas agora`}</span>
                  </span>
                  <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-bold", m.emRota ? "bg-sit-pronto-suave text-sit-pronto" : "bg-admin-muted")}>{m.emRota ? "Em rota" : "Na loja"}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        </div>

        <section aria-label="Mapa" className={cn("relative min-h-0 overflow-hidden rounded-mv border border-admin-border lg:block", aba === "mapa" ? "block" : "hidden")}>
          {pontos.length === 0 ? (
            <p className="grid h-40 place-items-center p-6 text-center text-sm text-admin-muted-foreground lg:h-full">Nenhuma localização para mostrar. A lista continua valendo.</p>
          ) : (
            <MapaCliente
              pontos={pontos}
              rota={sel?.rota}
              foco={{ chave: sel?.id ?? "geral", ids: sel ? ["loja", `d:${sel.id}`, `m:${sel.id}`] : undefined, esquerda: sel ? 320 : 0 }}
              onEscolher={(id) => id !== "loja" && setEscolhido(id.slice(2))}
              className="h-[60dvh] min-h-80 lg:h-full"
            />
          )}
          {pontos.length > 0 && (
            <>
              <button
                type="button"
                hidden={typeof document !== "undefined" && !document.fullscreenEnabled}
                suppressHydrationWarning
                aria-label="Tela cheia"
                onClick={(ev) => (document.fullscreenElement ? document.exitFullscreen() : ev.currentTarget.parentElement?.requestFullscreen())}
                className="absolute right-2.5 top-28 z-[500] grid size-11 place-items-center rounded-lg border [&[hidden]]:hidden border-admin-border bg-white shadow-sm"
              >
                <Maximize className="size-5" />
              </button>
              <ul aria-label="Legenda" className={cn("pointer-events-none absolute bottom-3 left-3 z-[500] flex gap-3 rounded-lg bg-white px-3 py-2 text-xs font-bold shadow-sm", sel && "max-lg:hidden")}>
                {[["bg-navy", "Loja e entregador"], ["bg-mostarda", "Destino"], ["bg-black/40", "Outras entregas"]].map(([cor, nome]) => (
                  <li key={nome} className="flex items-center gap-1.5">
                    <span aria-hidden className={cn("size-2.5 rounded-full", cor)} /> {nome}
                  </li>
                ))}
              </ul>
            </>
          )}
          {sel && (
            <div key={sel.id} className="mv-entrou fixed inset-x-2 bottom-20 z-[600] max-h-[55dvh] overflow-y-auto rounded-mv border border-admin-border bg-admin-card p-4 shadow-lg lg:absolute lg:inset-auto lg:left-3 lg:top-3 lg:max-h-[70%] lg:w-80">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-extrabold">
                    <OrigemBadge origem={sel.origem} altura={18} limpo /> {sel.numero}
                  </p>
                  <p className="text-sm">
                    {sel.cliente} · {sel.modalidade}
                  </p>
                </div>
                <button type="button" onClick={() => setEscolhido(null)} aria-label="Fechar detalhes" className="-m-2 grid size-11 shrink-0 place-items-center">
                  <X className="size-5" />
                </button>
              </div>
              <p className={cn("mt-2 flex items-center gap-2 text-sm font-extrabold", sel.atrasadaMin && "text-sit-erro")}>
                {sel.situacao === "rota" ? <Bike className="size-4" /> : sel.situacao === "coleta" ? <Package className="size-4" /> : <CircleCheck className="size-4" />}
                {sel.rotuloSituacao} · {quando(sel)}
              </p>
              <p className="text-xs text-admin-muted-foreground">
                {[sel.responsavel && `Entregador: ${sel.responsavel}`, gps(sel, agora)].filter(Boolean).join(" · ")}
              </p>
              {sel.rastreioProprio && (
                <div className="-mx-3 mt-2">
                  <RastreioBotoes pedido={sel.pedido} />
                </div>
              )}
              <Button asChild className="mt-2 w-full">
                <Link href={`${base}?pedido=${sel.id}`}>{sel.situacao === "coleta" ? "Abrir pedido e despachar" : "Abrir pedido"}</Link>
              </Button>
            </div>
          )}
        </section>
      </div>

      {retiradas.length > 0 && (
        <details className="rounded-mv border border-admin-border bg-admin-card px-4 text-sm">
          <summary className="min-h-11 cursor-pointer py-3 font-bold">Retiradas aguardando: {retiradas.length}</summary>
          <ul className="divide-y divide-admin-border pb-2">
            {retiradas.map((r) => (
              <li key={r.id}>
                <Link href={`${base}?pedido=${r.id}`} className="flex min-h-11 items-center gap-2 underline">
                  <b>{r.numero}</b> {r.cliente}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
