import type { StatusPedido } from "@/lib/types";
import { cn } from "@/lib/cn";
import { COR_SITUACAO } from "@/components/cliente/situacao";

const labels: Record<StatusPedido, string> = {
  aguardando_pagamento: "Aguardando pagamento",
  recebido: "Recebido",
  em_preparo: "Em preparo",
  finalizado: "Pronto para retirada",
  retirado: "Retirado",
  cancelado: "Cancelado",
};

const estilos: Record<StatusPedido, string> = {
  aguardando_pagamento: COR_SITUACAO.pendente.selo,
  recebido: COR_SITUACAO.preparo.selo,
  em_preparo: COR_SITUACAO.preparo.selo,
  finalizado: COR_SITUACAO.pronto.selo,
  retirado: COR_SITUACAO.concluido.selo,
  cancelado: COR_SITUACAO.erro.selo,
};

export function StatusBadge({ status }: { status: StatusPedido }) {
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-1 text-xs font-extrabold whitespace-nowrap",
        estilos[status],
      )}
    >
      {labels[status]}
    </span>
  );
}
