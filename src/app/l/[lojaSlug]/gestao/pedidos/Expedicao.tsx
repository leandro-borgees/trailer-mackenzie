"use client";

// Peças da Expedição no detalhe do pedido: sequência de eventos, entregador e aviso do canal.
import { useState } from "react";
import { Bike, Check, Circle, Info, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { formatDataHora } from "@/lib/format";
import { codigoPedido } from "@/lib/pedidos/codigo";
import { avisoDoCanal, linhaDoTempo, modalidade, responsavelDoPedido, rotuloModalidade, temSaidaDaLoja } from "@/lib/pedidos/expedicao";
import { cn } from "@/lib/cn";
import type { PedidoAdmin } from "@/lib/types";
import { Recolhido } from "./pedido-comum";

/** Grava o responsável. `visto` é o nome que estava na tela; devolve false se não gravou. */
export type DefinirResponsavel = (pedidoId: string, nome: string, visto: string | null) => Promise<boolean>;

function Responsavel({ pedido, onDefinir }: { pedido: PedidoAdmin; onDefinir: DefinirResponsavel }) {
  const atual = responsavelDoPedido(pedido);
  const [nome, setNome] = useState(atual ?? "");
  const [visto, setVisto] = useState(atual);
  const [enviando, setEnviando] = useState(false);
  // outro operador mudou o nome: mostra o valor novo em vez do que estava digitado
  if (atual !== visto) {
    setVisto(atual);
    setNome(atual ?? "");
  }
  const limpo = nome.trim();
  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (enviando || limpo === (atual ?? "")) return;
        setEnviando(true);
        try {
          await onDefinir(pedido.id, limpo, atual);
        } finally {
          setEnviando(false);
        }
      }}
    >
      <label className="block text-xs font-extrabold" htmlFor={`responsavel-${pedido.id}`}>
        Quem vai levar
      </label>
      <div className="flex gap-2">
        <input
          id={`responsavel-${pedido.id}`}
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          maxLength={60}
          placeholder="Nome do entregador"
          className="h-11 min-w-0 flex-1 rounded-md border border-admin-input bg-admin-card px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-admin-ring sm:text-sm"
        />
        <Button type="submit" variant="outline" className="h-11" disabled={enviando || limpo === (atual ?? "")}>
          {enviando ? <Loader2 className="animate-spin" /> : <Bike />}
          {atual && !limpo ? "Remover" : atual ? "Trocar" : "Definir"}
        </Button>
      </div>
      <p className="text-xs text-admin-muted-foreground">Definir o entregador não registra a saída: o pedido continua em Prontos.</p>
    </form>
  );
}

export function DetalheExpedicao({ pedido, onDefinir }: { pedido: PedidoAdmin; onDefinir?: DefinirResponsavel }) {
  if (pedido.status !== "finalizado" && pedido.status !== "retirado") return null;
  const m = modalidade(pedido);
  const aviso = pedido.status === "finalizado" ? avisoDoCanal(pedido) : null;
  const eventos = linhaDoTempo(pedido);
  const emProntos = pedido.status === "finalizado" && !eventos.find((e) => e.id === "saida")?.feito;
  const nome = responsavelDoPedido(pedido);
  const codigoRetirada = pedido.origem_dados?.codigo_retirada || codigoPedido(pedido);
  return (
    <section aria-label="Expedição" className="space-y-3">
      <p className="text-sm font-semibold text-admin-muted-foreground">{rotuloModalidade(pedido)}</p>

      {m === "retirada" && emProntos && (
        <div className="rounded-lg bg-admin-muted px-4 py-3 text-center">
          <p className="text-xs font-bold text-admin-muted-foreground">Confira o código com o cliente</p>
          <p className="text-3xl font-extrabold tabular-nums">{codigoRetirada}</p>
        </div>
      )}


      {temSaidaDaLoja(pedido) && emProntos && onDefinir && <Responsavel pedido={pedido} onDefinir={onDefinir} />}
      {m === "propria" && nome && !(emProntos && onDefinir) && (
        <p className="text-sm">
          Entregador: <b>{nome}</b>
        </p>
      )}

      {aviso && (
        <p className="flex items-start gap-2 rounded-lg bg-admin-muted px-3 py-2 text-xs font-semibold">
          <Info className="mt-0.5 size-4 shrink-0" /> {aviso}
        </p>
      )}

      <Recolhido titulo="Linha do tempo">
        <ol className="space-y-2">
          {eventos.map((e) => (
            <li key={e.id} className={cn("flex items-center gap-3 text-sm", !e.feito && "text-admin-muted-foreground")}>
              <span className={cn("grid size-6 shrink-0 place-items-center rounded-full", e.feito ? "bg-sit-pronto text-white" : "border border-admin-border")}>
                {e.feito ? <Check className="size-3.5" /> : <Circle className="size-2" />}
              </span>
              <span className="min-w-0 flex-1 font-bold">{e.titulo}</span>
              {e.quando && <time dateTime={e.quando} className="shrink-0 text-xs tabular-nums">{formatDataHora(e.quando)}</time>}
            </li>
          ))}
        </ol>
      </Recolhido>
    </section>
  );
}
