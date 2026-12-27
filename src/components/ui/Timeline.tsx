import { cn } from "@/lib/cn";
import { COR_SITUACAO, type Situacao } from "@/components/cliente/situacao";
import type { StatusPedido } from "@/lib/types";
import type { EntregaStatus } from "@/lib/entrega/pedido";

// Janela de ±5min ao redor da previsão calculada no servidor (ver
// atualizar_status_pedido) — uma janela transmite mais confiança que um
// horário exato que pode não bater.
export function formatarJanelaHorario(prontoEstimadoEm: string): string {
  const alvo = new Date(prontoEstimadoEm);
  const inicio = new Date(alvo.getTime() - 5 * 60_000);
  const fim = new Date(alvo.getTime() + 5 * 60_000);
  const fmt = (d: Date) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  return `${fmt(inicio)} e ${fmt(fim)}`;
}

export interface HorariosDoPedido {
  recebido?: string | null;
  pronto?: string | null;
  saiu?: string | null;
  concluido?: string | null;
}

const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

/** Passos lado a lado, para caber acima da dobra. O passo atual usa a cor da situação dele; a hora só aparece quando foi registrada. */
export function Timeline({
  status,
  entrega = false,
  entregaStatus,
  horarios = {},
}: {
  status: StatusPedido;
  entrega?: boolean;
  entregaStatus?: EntregaStatus | null;
  horarios?: HorariosDoPedido;
}) {
  const passos: Array<{ rotulo: string; situacao: Situacao; quando?: string | null }> = [
    { rotulo: "Pedido recebido", situacao: "pronto", quando: horarios.recebido },
    { rotulo: "Preparando", situacao: "preparo" },
    entrega
      ? { rotulo: "Saiu para entrega", situacao: "entrega", quando: horarios.saiu }
      : { rotulo: "Pronto", situacao: "pronto", quando: horarios.pronto },
    { rotulo: entrega ? "Entregue" : "Retirado", situacao: "concluido", quando: horarios.concluido },
  ];

  // `feitos` = passos concluídos; `atual` = passo acontecendo agora (-1: ainda não pago).
  let feitos = status === "aguardando_pagamento" ? 0 : 1;
  let atual = -1;
  if (status === "retirado") feitos = 4;
  else if (status === "recebido" || status === "em_preparo") atual = 1;
  else if (status === "finalizado") {
    if (entrega && entregaStatus !== "a_caminho") {
      // pronto, mas ainda na loja
      passos[1] = { rotulo: "Pronto, saindo", situacao: "pronto", quando: horarios.pronto };
      atual = 1;
    } else {
      feitos = 2;
      atual = 2;
    }
  }

  return (
    <ol aria-label="Andamento do pedido" className="grid grid-cols-4">
      {passos.map((passo, i) => {
        const feito = i < feitos;
        const agora = i === atual;
        const cor = COR_SITUACAO[passo.situacao];
        return (
          <li key={passo.rotulo} aria-current={agora ? "step" : undefined} className="relative flex min-w-0 flex-col items-center px-0.5 text-center">
            {i > 0 && (
              <span aria-hidden className="absolute top-[13px] right-[calc(50%+18px)] left-[calc(-50%+18px)] h-0.5 rounded-full bg-line">
                {(feito || agora) && <span className="mv-enche block h-full rounded-full bg-sit-pronto" style={{ animationDelay: `${i * 220}ms` }} />}
              </span>
            )}
            <span
              aria-hidden
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full text-[0.8rem] font-extrabold",
                agora ? cn(cor.cheio, "mv-pulsa text-white") : feito ? "bg-sit-pronto-suave text-sit-pronto" : "bg-bege text-ink-soft",
              )}
            >
              {feito && !agora ? "✓" : i + 1}
            </span>
            <span className={cn("mt-1.5 text-[0.75rem] leading-tight", agora ? cn("font-extrabold", cor.texto) : feito ? "font-bold" : "text-ink-soft")}>
              {passo.rotulo}
              <span className="sr-only">{feito && !agora ? ", concluído" : agora ? ", agora" : ", aguardando"}</span>
            </span>
            {(agora || feito) && passo.quando && <span className="text-[0.75rem] text-ink-soft tabular-nums">{hora(passo.quando)}</span>}
          </li>
        );
      })}
    </ol>
  );
}
