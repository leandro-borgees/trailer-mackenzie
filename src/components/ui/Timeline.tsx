import { cn } from "@/lib/cn";
import type { StatusPedido } from "@/lib/types";
import type { EntregaStatus } from "@/lib/entrega/pedido";

const etapas: Array<{ chave: StatusPedido; label: string; desc: string }> = [
  { chave: "aguardando_pagamento", label: "Aguardando pagamento", desc: "Confirmando seu pagamento" },
  { chave: "recebido", label: "Pedido recebido", desc: "A loja recebeu seu pedido" },
  { chave: "em_preparo", label: "Em preparo", desc: "Seu pedido está sendo feito" },
  { chave: "finalizado", label: "Pronto para retirada", desc: "Pode vir buscar!" },
];

// Entrega própria: pronto -> a caminho -> entregue (o status do pedido sozinho não distingue).
const etapasEntrega: Array<{ chave: string; label: string; desc: string }> = [
  { chave: "aguardando_pagamento", label: "Aguardando pagamento", desc: "Confirmando seu pagamento" },
  { chave: "em_preparo", label: "Em preparo", desc: "Seu pedido está sendo feito" },
  { chave: "pronto", label: "Pronto", desc: "Já vai sair para entrega" },
  { chave: "a_caminho", label: "Saiu para entrega", desc: "Está a caminho do seu endereço" },
  { chave: "entregue", label: "Entregue", desc: "Bom apetite!" },
];

function chaveEntrega(status: StatusPedido, entregaStatus?: EntregaStatus | null): string {
  if (status === "retirado") return "entregue";
  if (status === "finalizado") return entregaStatus === "a_caminho" ? "a_caminho" : "pronto";
  if (status === "recebido") return "em_preparo";
  return status;
}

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

export function Timeline({
  status,
  prontoEstimadoEm,
  entrega = false,
  entregaStatus,
}: {
  status: StatusPedido;
  prontoEstimadoEm?: string | null;
  entrega?: boolean;
  entregaStatus?: EntregaStatus | null;
}) {
  const etapas_ = entrega ? etapasEntrega : etapas;
  const chaveAtual = entrega ? chaveEntrega(status, entregaStatus) : status === "retirado" ? "finalizado" : status;
  // entrega concluída: todas as etapas (inclusive "Entregue") ficam marcadas como feitas
  const atual = entrega && chaveAtual === "entregue" ? etapas_.length : etapas_.findIndex((e) => e.chave === chaveAtual);

  return (
    <div className="mx-5 mb-7">
      {etapas_.map((etapa, i) => {
        const estado = i < atual ? "done" : i === atual ? "active" : "pendente";
        const ultimo = i === etapas_.length - 1;
        const mostrarPrevisao = etapa.chave === "em_preparo" && estado === "active" && prontoEstimadoEm;
        return (
          <div key={etapa.chave} className="flex gap-3.5">
            <div className="flex flex-col items-center">
              <div
                className={cn(
                  "flex h-[34px] w-[34px] flex-none items-center justify-center rounded-full border-2 text-sm font-extrabold",
                  estado === "done" && "border-green bg-green text-white",
                  estado === "active" &&
                    "border-orange bg-orange text-white shadow-[0_0_0_5px_#FCE6D2]",
                  estado === "pendente" && "border-line bg-white text-ink-soft",
                )}
              >
                {estado === "done" ? "✓" : i + 1}
              </div>
              {!ultimo && (
                <div className={cn("min-h-[34px] w-0.5 flex-1", estado === "done" ? "bg-green" : "bg-line")} />
              )}
            </div>
            <div className={cn("pb-8.5", ultimo && "pb-0")}>
              <div className={cn("text-[0.95rem] font-extrabold", estado === "pendente" ? "text-ink-soft" : "text-dark")}>
                {etapa.label}
              </div>
              <div className={cn("mt-0.5 text-[0.8rem]", estado === "active" ? "font-bold text-orange-deep" : "text-ink-soft")}>
                {etapa.desc}
              </div>
              {mostrarPrevisao && (
                <div className="mt-1.5 inline-flex items-center rounded-full bg-[#FFF6EC] px-3 py-1 text-[0.78rem] font-extrabold text-orange-deep">
                  Previsão: entre {formatarJanelaHorario(prontoEstimadoEm)}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
