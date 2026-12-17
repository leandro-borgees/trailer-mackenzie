// Puro: como o pedido de ENTREGA própria aparece no painel, na comanda e pro cliente.
import type { Pedido, StatusPedido } from "@/lib/types";

export interface EnderecoEntrega {
  cep: string;
  logradouro: string;
  numero: string;
  complemento?: string | null;
  bairro?: string | null;
  cidade: string;
  uf: string;
  referencia?: string | null;
  lat?: number;
  lng?: number;
  precisao?: "rua" | "cep";
}

export type EntregaStatus = "aguardando_despacho" | "a_caminho" | "entregue";

type PedidoEntrega = Pick<Pedido, "status" | "tipo_entrega" | "entrega_status"> &
  Partial<Pick<Pedido, "origem_dados">> & { saiu_em?: string | null };

/** Pedido de entrega da própria loja (o do iFood tem `origem_dados.tipo`, à parte). */
export const ehEntregaPropria = (p: Pick<Pedido, "tipo_entrega">): boolean => p.tipo_entrega === "entrega";

/** Pedido do iFood entregue pela própria loja: no painel passa por "Saiu para entrega" (dispatch) e "Entregue". */
export const ehEntregaIfoodPropria = (p: Pick<Pedido, "origem" | "origem_dados">): boolean =>
  p.origem === "ifood" && p.origem_dados?.tipo === "entrega" && p.origem_dados?.entregue_por === "MERCHANT";

/** Entrega com etapa de saída no painel (própria do sistema ou do iFood com entrega da loja). */
export const temEtapaDeEntrega = (p: Pick<Pedido, "tipo_entrega" | "origem" | "origem_dados">): boolean =>
  ehEntregaPropria(p) || ehEntregaIfoodPropria(p);

const cepComHifen = (cep: string) => (/^\d{8}$/.test(cep) ? `${cep.slice(0, 5)}-${cep.slice(5)}` : cep);

/** "Avenida T 4, 100 - Apto 1 - Setor Bueno, Goiânia/GO - CEP 74230-030" */
export function formatarEndereco(e: EnderecoEntrega): string {
  const rua = [e.logradouro, e.numero].filter(Boolean).join(", ");
  const partes = [rua, e.complemento, e.bairro ? `${e.bairro}, ${e.cidade}/${e.uf}` : `${e.cidade}/${e.uf}`].filter(Boolean);
  return `${partes.join(" - ")} - CEP ${cepComHifen(e.cep)}`;
}

/** Link do Google Maps pelo TEXTO do endereço (o que o cliente digitou é o que vale; lat/lng é só da cotação). */
export function linkMapa(e: EnderecoEntrega): string {
  const consulta = [e.logradouro, e.numero, e.bairro, e.cidade, e.uf].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(consulta)}`;
}

const STATUS_BASE: Record<StatusPedido, string> = {
  aguardando_pagamento: "Aguardando pagamento",
  recebido: "Recebido",
  em_preparo: "Em preparo",
  finalizado: "Aguardando retirada",
  retirado: "Retirado",
  cancelado: "Cancelado",
};

/** Rótulo do status pro lojista: na entrega "pronto" e "retirado" viram "Pronto para entrega"/"Saiu"/"Entregue". */
export function rotuloStatusPedido(p: PedidoEntrega): string {
  if (p.tipo_entrega === "entrega" || p.origem_dados?.tipo === "entrega") {
    if (p.status === "finalizado") return p.entrega_status === "a_caminho" || p.saiu_em ? "Saiu para entrega" : "Pronto para entrega";
    if (p.status === "retirado") return "Entregue";
  }
  return STATUS_BASE[p.status];
}
