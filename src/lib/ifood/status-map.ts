import type { StatusPedido } from "@/lib/types";

// Evento do iFood -> ação no Trailler. Códigos curtos da API de eventos:
// PLC novo · CFM confirmado · RTP pronto p/ retirada · DSP saiu p/ entrega ·
// CON concluído · CAN cancelado. Os demais (negociação/disputa etc.) ainda
// não são tratados: são só registrados e confirmados (ack) pra não repetirem.
export type AcaoEvento =
  | { tipo: "registrar" }
  | { tipo: "status"; status: Extract<StatusPedido, "em_preparo" | "finalizado" | "retirado" | "cancelado"> }
  | { tipo: "ignorar" };

export function acaoDoEvento(codigo: string): AcaoEvento {
  switch (codigo) {
    case "PLC":
      return { tipo: "registrar" };
    case "CFM":
      return { tipo: "status", status: "em_preparo" };
    case "RTP":
    case "DSP":
      return { tipo: "status", status: "finalizado" };
    case "CON":
      return { tipo: "status", status: "retirado" };
    case "CAN":
      return { tipo: "status", status: "cancelado" };
    default:
      return { tipo: "ignorar" };
  }
}
