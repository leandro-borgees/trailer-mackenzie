import type { StatusPedido } from "@/lib/types";
import { cn } from "@/lib/cn";

const labels: Record<StatusPedido, string> = {
  aguardando_pagamento: "Aguardando pagamento",
  recebido: "Recebido",
  em_preparo: "Em preparo",
  finalizado: "Pronto para retirada",
  retirado: "Retirado",
  cancelado: "Cancelado",
};

const estilos: Record<StatusPedido, string> = {
  aguardando_pagamento: "bg-amber-tint text-amber",
  recebido: "bg-amber-tint text-amber",
  em_preparo: "bg-blue-tint text-blue",
  finalizado: "bg-green-tint text-green",
  retirado: "bg-green-tint text-green",
  cancelado: "bg-red-tint text-red",
};

export function StatusBadge({ status }: { status: StatusPedido }) {
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-1 text-[0.68rem] font-extrabold whitespace-nowrap",
        estilos[status],
      )}
    >
      {labels[status]}
    </span>
  );
}
