import { cn } from "@/lib/cn";
import type { StatusPedido } from "@/lib/types";

const etapas: Array<{ chave: StatusPedido; label: string; desc: string }> = [
  { chave: "aguardando_pagamento", label: "Aguardando pagamento", desc: "Confirmando seu pagamento" },
  { chave: "recebido", label: "Pedido recebido", desc: "A loja recebeu seu pedido" },
  { chave: "em_preparo", label: "Em preparo", desc: "Seu pedido está sendo feito" },
  { chave: "finalizado", label: "Pronto para retirada", desc: "Pode vir buscar!" },
];

export function Timeline({ status }: { status: StatusPedido }) {
  const atual = etapas.findIndex((e) => e.chave === status);

  return (
    <div className="mx-5 mb-7">
      {etapas.map((etapa, i) => {
        const estado = i < atual ? "done" : i === atual ? "active" : "pendente";
        const ultimo = i === etapas.length - 1;
        return (
          <div key={etapa.chave} className="flex gap-3.5">
            <div className="flex flex-col items-center">
              <div
                className={cn(
                  "flex h-[30px] w-[30px] flex-none items-center justify-center rounded-full border-2 text-sm font-extrabold",
                  estado === "done" && "border-dark bg-dark text-white",
                  estado === "active" &&
                    "border-orange bg-orange text-white shadow-[0_0_0_5px_#FCE6D2]",
                  estado === "pendente" && "border-line bg-white text-ink-soft",
                )}
              >
                {estado === "done" ? "✓" : i + 1}
              </div>
              {!ultimo && (
                <div className={cn("min-h-[34px] w-0.5 flex-1", estado === "done" ? "bg-dark" : "bg-line")} />
              )}
            </div>
            <div className={cn("pb-8.5", ultimo && "pb-0")}>
              <div className={cn("text-[0.95rem] font-extrabold", estado === "pendente" ? "text-ink-soft" : "text-dark")}>
                {etapa.label}
              </div>
              <div className={cn("mt-0.5 text-[0.8rem]", estado === "active" ? "font-bold text-orange-deep" : "text-ink-soft")}>
                {etapa.desc}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
