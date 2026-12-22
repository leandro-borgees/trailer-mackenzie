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

/** Três passos na horizontal. O passo atual usa a cor da situação dele. */
export function Timeline({ status, entrega = false, entregaStatus }: { status: StatusPedido; entrega?: boolean; entregaStatus?: EntregaStatus | null }) {
  const passos: Array<{ rotulo: string; situacao: Situacao }> = entrega
    ? [
        { rotulo: "Preparando", situacao: "preparo" },
        { rotulo: "Saiu para entrega", situacao: "entrega" },
        { rotulo: "Entregue", situacao: "concluido" },
      ]
    : [
        { rotulo: "Preparando", situacao: "preparo" },
        { rotulo: "Pronto", situacao: "pronto" },
        { rotulo: "Retirado", situacao: "concluido" },
      ];

  // -1: ainda não pago. `feitos` = passos concluídos; `atual` = passo acontecendo agora.
  let feitos = 0;
  let atual = -1;
  if (status === "retirado") feitos = 3;
  else if (status === "recebido" || status === "em_preparo") atual = 0;
  else if (status === "finalizado") {
    if (entrega && entregaStatus !== "a_caminho") {
      // pronto, mas ainda na loja: o primeiro passo é o atual, já em "pronto"
      passos[0] = { rotulo: "Pronto, saindo", situacao: "pronto" };
      atual = 0;
    } else {
      feitos = 1;
      atual = 1;
    }
  }

  return (
    <ol aria-label="Andamento do pedido" className="grid grid-cols-3">
      {passos.map((passo, i) => {
        const feito = i < feitos;
        const agora = i === atual;
        const cor = COR_SITUACAO[passo.situacao];
        return (
          <li key={passo.rotulo} aria-current={agora ? "step" : undefined} className="relative flex flex-col items-center gap-1.5 text-center">
            {i > 0 && <span aria-hidden className={cn("absolute top-4 right-1/2 h-0.5 w-full", i <= feitos ? "bg-sit-pronto" : "bg-line")} />}
            <span
              className={cn(
                "relative z-10 flex h-8 w-8 items-center justify-center rounded-full border-2 text-[0.85rem] font-extrabold",
                agora ? cn(cor.cheio, cor.borda, "text-white") : feito ? (passo.situacao === "concluido" ? "border-sit-concluido bg-sit-concluido text-white" : "border-sit-pronto bg-sit-pronto text-white") : "border-line bg-card text-ink-soft",
              )}
            >
              {feito && !agora ? "✓" : i + 1}
            </span>
            <span className={cn("px-1 text-[0.78rem] leading-tight", agora ? cn("font-extrabold", cor.texto) : feito ? "font-bold" : "text-ink-soft")}>
              {passo.rotulo}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
