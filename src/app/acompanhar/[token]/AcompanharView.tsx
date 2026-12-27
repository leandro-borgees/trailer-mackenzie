"use client";

import { useEffect, useState } from "react";
import { Check, Clock, Headphones, ShoppingBag } from "lucide-react";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { MapaCliente, type PontoMapa } from "@/components/mapa/MapaCliente";
import { CabecalhoEntrega, Folha } from "@/components/entrega/Cabecalho";
import { estimarChegada } from "@/lib/entrega/rastreio";
import type { Acompanhamento } from "@/lib/entrega/links";
import { formatarJanelaHorario } from "@/components/ui/Timeline";
import { formatHora } from "@/lib/format";
import { cn } from "@/lib/cn";

const CONSULTA_MS = 8_000;

const FRASE: Record<Acompanhamento["estado"], string> = {
  preparando: "Seu pedido está sendo preparado",
  pronto: "Seu pedido está pronto e já vai sair",
  rota: "Seu pedido saiu para entrega",
  entregue: "Pedido entregue. Bom apetite!",
  cancelado: "Esse pedido foi cancelado",
};

// uma cor por situação, sempre junto da frase e do nome da etapa
const COR: Record<Acompanhamento["estado"], { faixa: string; ponto: string }> = {
  preparando: { faixa: "bg-sit-preparo-suave text-sit-preparo", ponto: "bg-sit-preparo" },
  pronto: { faixa: "bg-sit-pronto-suave text-sit-pronto", ponto: "bg-sit-pronto" },
  rota: { faixa: "bg-sit-entrega-suave text-sit-entrega", ponto: "bg-sit-entrega" },
  entregue: { faixa: "bg-sit-pronto-suave text-sit-pronto", ponto: "bg-sit-pronto" },
  cancelado: { faixa: "bg-sit-erro-suave text-sit-erro", ponto: "bg-sit-erro" },
};

const ETAPAS = ["Recebido", "Preparo", "Em rota", "Entregue"];
const ETAPA_ATUAL: Record<Acompanhamento["estado"], number> = { preparando: 1, pronto: 1, rota: 2, entregue: 4, cancelado: -1 };

function useAcompanhamento(token: string) {
  const [dados, setDados] = useState<Acompanhamento | null>(null);
  const [falha, setFalha] = useState<"" | "link" | "rede">("");
  const [agora, setAgora] = useState(() => Date.now());

  useEffect(() => {
    let parou = false;
    let t: ReturnType<typeof setTimeout>;
    let erros = 0;
    async function consultar() {
      clearTimeout(t);
      if (parou || document.visibilityState !== "visible") return;
      try {
        const r = await fetch(`/api/entrega/rastreio/acompanhar?token=${encodeURIComponent(token)}`, { cache: "no-store" });
        if (parou) return;
        if (r.status === 410 || r.status === 404) return setFalha("link");
        if (!r.ok) throw new Error();
        const d = (await r.json()) as Acompanhamento;
        erros = 0;
        setFalha("");
        setDados(d);
        setAgora(Date.now());
        if (d.estado === "entregue" || d.estado === "cancelado") return;
      } catch {
        erros++;
        if (!parou) setFalha("rede");
        setAgora(Date.now());
      }
      t = setTimeout(consultar, Math.min(60_000, CONSULTA_MS * 2 ** erros));
    }
    consultar();
    document.addEventListener("visibilitychange", consultar);
    return () => {
      parou = true;
      clearTimeout(t);
      document.removeEventListener("visibilitychange", consultar);
    };
  }, [token]);

  return { dados, falha, agora };
}

function Etapas({ atual, cor }: { atual: number; cor: string }) {
  return (
    <ol className="mt-5 grid grid-cols-4">
      {ETAPAS.map((nome, i) => {
        const feita = i < atual;
        const agora = i === atual;
        return (
          <li key={nome} aria-current={agora ? "step" : undefined} className="relative flex flex-col items-center text-center">
            {i > 0 && <span aria-hidden className={cn("absolute right-1/2 top-3.5 h-0.5 w-full", i <= atual ? "bg-navy" : "bg-borda-forte")} />}
            <span className={cn("relative z-10 grid size-7 place-items-center rounded-full border-2", feita ? "border-navy bg-navy text-white" : agora ? cn("border-transparent", cor) : "border-borda-forte bg-white")}>
              {feita ? <Check className="size-4" strokeWidth={3} /> : agora ? <span className="size-2 rounded-full bg-white" /> : null}
            </span>
            <span className={cn("mt-2 text-xs font-bold", feita || agora ? "text-navy" : "text-admin-muted-foreground")}>
              {nome}
              <span className="sr-only">{feita ? " (concluída)" : agora ? " (agora)" : ""}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const botao = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold no-underline active:scale-[0.98]";

export function AcompanharView({ token }: { token: string }) {
  const { dados: d, falha, agora } = useAcompanhamento(token);

  if (falha === "link")
    return (
      <main className="admin-theme mx-auto min-h-dvh max-w-md bg-white">
        <CabecalhoEntrega>{null}</CabecalhoEntrega>
        <div className="p-6">
          <h1 className="text-2xl font-extrabold">Link expirado</h1>
          <p className="mt-2 text-admin-muted-foreground">Este link de acompanhamento não vale mais. Peça um novo à loja.</p>
        </div>
      </main>
    );
  if (!d)
    return (
      <main className="admin-theme mx-auto min-h-dvh max-w-md bg-white" role="status">
        <CabecalhoEntrega>{null}</CabecalhoEntrega>
        {falha === "rede" ? <p className="p-6 font-bold">Sem conexão. Tentando de novo...</p> : <p className="p-6 text-admin-muted-foreground">Carregando seu pedido...</p>}
      </main>
    );

  const acabou = d.estado === "entregue" || d.estado === "cancelado";
  const chegada = d.entregador ? estimarChegada(d.entregador, d.destino, agora) : null;
  const antiga = chegada?.tipo === "desatualizada";
  const pontos: PontoMapa[] = [
    ...(d.pontoLoja ? [{ id: "loja", ...d.pontoLoja, tipo: "loja" as const, rotulo: d.loja }] : []),
    ...(d.destino ? [{ id: "destino", ...d.destino, tipo: "destino" as const, rotulo: "Seu endereço" }] : []),
    ...(d.entregador ? [{ id: "moto", lat: d.entregador.lat, lng: d.entregador.lng, tipo: "entregador" as const, rotulo: "Entregador" }] : []),
  ];
  const temMapa = !acabou && !d.rastreioOficial && pontos.length > 0;
  const loja = d.telefoneLoja;
  const passou = !!d.previsao && Date.parse(d.previsao) + 5 * 60_000 < agora;

  return (
    <main className={cn("admin-theme mx-auto min-h-dvh max-w-md bg-white text-navy", temMapa && "lg:max-w-5xl")}>
      <CabecalhoEntrega>
        <span className="truncate font-bold">{d.loja}</span>
      </CabecalhoEntrega>
      <div className="px-4 py-3">
        <h1 className="text-2xl font-extrabold tracking-tight">Pedido #{d.numero}</h1>
        <p aria-live="polite" className={cn("mt-2 flex items-center gap-3 rounded-xl px-4 py-3 font-extrabold", COR[d.estado].faixa)}>
          <span aria-hidden className={cn("size-3 shrink-0 rounded-full", COR[d.estado].ponto)} />
          {FRASE[d.estado]}
        </p>
      </div>
      <div className={cn(temMapa && "lg:grid lg:grid-cols-[1.3fr_1fr] lg:items-stretch")}>
        {temMapa && (
          <div className="relative">
            <MapaCliente pontos={pontos} rota={d.rota?.linha} foco={{ chave: d.entregador ? "moto" : "parado" }} className="h-[42dvh] min-h-64 lg:h-full lg:min-h-[32rem]" />
            {d.estado === "rota" && (
              <p className="absolute left-3 top-3 z-[500] max-w-[70%] rounded-lg bg-white px-3 py-2 text-xs font-bold shadow-md">
                {!d.entregador ? "Aguardando a localização do entregador" : antiga ? `Sem sinal. Última posição às ${formatHora(d.entregador.atualizado_em)}` : `Atualizado às ${formatHora(d.entregador.atualizado_em)}`}
              </p>
            )}
          </div>
        )}
        <Folha solta={!temMapa}>
          {falha === "rede" && <p role="status" className="mb-3 rounded-lg bg-sit-preparo-suave px-3 py-2 text-sm font-bold text-sit-preparo">Sem conexão. Mostrando a última informação recebida.</p>}
          {!acabou && (
            <>
              <p className="flex items-center gap-2 text-sm font-bold">
                <Clock className="size-5" /> Previsão de chegada
              </p>
              {passou ? (
                <p className="mt-1 text-lg font-extrabold">Passou do horário previsto. Se precisar, fale com a loja.</p>
              ) : d.previsao ? (
                <p className="mt-1 text-4xl font-extrabold tabular-nums tracking-tight">{formatarJanelaHorario(d.previsao).replace(" e ", " – ")}</p>
              ) : (
                <p className="mt-1 text-lg font-extrabold">Ainda não disponível</p>
              )}
              {d.estado === "rota" && (
                <p className="text-sm text-admin-muted-foreground">
                  {d.rota && !antiga ? `${d.rota.km.toFixed(1).replace(".", ",")} km até você, cerca de ${d.rota.min} min` : chegada?.tipo === "chegando" ? "O entregador está chegando" : chegada?.tipo === "minutos" ? `A cerca de ${chegada.min} min (estimativa em linha reta)` : "A caminho do seu endereço"}
                </p>
              )}
            </>
          )}
          {d.estado === "entregue" && d.concluidoEm && <p className="font-bold">Entregue às {formatHora(d.concluidoEm)}.</p>}
          {d.estado !== "cancelado" && <Etapas atual={ETAPA_ATUAL[d.estado]} cor={COR[d.estado].ponto} />}
          {d.rastreioOficial && (
            <a href={d.rastreioOficial} target="_blank" rel="noopener noreferrer" className={cn(botao, "mt-5 w-full border border-navy bg-white text-navy")}>
              <ChannelLogo origem="ifood" altura={20} /> Acompanhar no mapa oficial
            </a>
          )}
          <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-admin-border p-4">
            <div className="min-w-0">
              <p className="truncate font-extrabold">{d.responsavel ?? d.loja}</p>
              <p className="text-sm text-admin-muted-foreground">{d.responsavel ? "Entregador" : "Fale com a loja se precisar"}</p>
            </div>
            {loja && (
              <a href={`tel:${loja}`} className={cn(botao, "border border-navy text-navy")}>
                <Headphones className="size-4" /> Ajuda
              </a>
            )}
          </div>
          {d.itens.length > 0 && (
            <section className="mt-3 rounded-2xl border border-admin-border p-4">
              <h2 className="flex items-center gap-2 font-extrabold">
                <ShoppingBag className="size-5" /> Seu pedido
              </h2>
              <ul className="mt-2 divide-y divide-admin-border text-sm">
                {d.itens.map((i, n) => (
                  <li key={n} className="py-2 font-bold">
                    {i.quantidade}× {i.nome}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </Folha>
      </div>
    </main>
  );
}
