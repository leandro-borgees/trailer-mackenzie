// Shipping "na plataforma": entregador do iFood para um pedido que NASCEU no iFood (entrega da própria loja).
// Estado em `pedidos.entrega_dados.ifood_plataforma`; o pedido em si (status, entrega_status) NÃO muda aqui: quem o move
// continua sendo o fluxo normal do iFood (Pronto, Saiu para entrega, Entregue). Parte PURA (vale no navegador também); o banco fica em shipping-plataforma.ts.
import { plataformaAtiva, type DadosIfoodPlataforma } from "./shipping-tipos";

export interface PedidoParaPlataforma {
  origem?: string;
  status: string;
  entrega_status?: string | null;
  origem_pedido_id?: string | null;
  origem_dados?: { tipo?: string | null; entregue_por?: string | null } | null;
  entrega_dados?: { ifood_plataforma?: DadosIfoodPlataforma } | null;
}

/** Pedido do iFood que a loja entrega e que ainda pode pedir entregador do iFood (backup ou pico). `null` = pode. */
export function podeSolicitarNaPlataforma(p: PedidoParaPlataforma): string | null {
  if (p.origem !== "ifood" || !p.origem_pedido_id) return "Só pedido do iFood pede entregador por aqui.";
  if (p.origem_dados?.tipo !== "entrega" || p.origem_dados?.entregue_por !== "MERCHANT") return "Este pedido não é de entrega da loja.";
  if (!["em_preparo", "recebido", "finalizado"].includes(p.status)) return "O pedido precisa estar em andamento.";
  if ((p.entrega_status ?? "aguardando_despacho") !== "aguardando_despacho") return "Este pedido já saiu para entrega.";
  const atual = p.entrega_dados?.ifood_plataforma;
  if (plataformaAtiva(atual)) return "Já existe um entregador do iFood pedido para este pedido.";
  // o iFood aceita UM pedido de entregador por pedido, mesmo depois de cancelado (recusa com "a driver request has already been made")
  if (atual?.estado === "cancelada") return "O iFood só aceita um pedido de entregador por pedido, e este já foi cancelado.";
  return null;
}

export type EfeitoPlataforma = { estado: string | null; dados: Partial<DadosIfoodPlataforma> };

/** Eventos de entrega do iFood que valem para pedido da plataforma. `null` = não é nosso (segue o fluxo normal). */
export function classificarEventoPlataforma(evento: { code?: string; fullCode?: string; metadata?: Record<string, unknown> }): EfeitoPlataforma | null {
  switch ((evento.fullCode || evento.code || "").toUpperCase()) {
    case "REQUEST_DRIVER":
    case "REQUEST_DRIVER_SUCCESS":
      return { estado: "solicitada", dados: {} };
    case "REQUEST_DRIVER_FAILED":
      return { estado: "falhou", dados: { erro: "O iFood não conseguiu alocar um entregador." } };
    case "ASSIGN_DRIVER":
      return { estado: "motorista_atribuido", dados: {} };
    case "DELIVERY_DROP_CODE_REQUESTED": {
      const c = evento.metadata?.CODE;
      return { estado: null, dados: typeof c === "string" || typeof c === "number" ? { codigo: String(c) } : {} };
    }
    case "DELIVERY_IN_TRANSIT":
      return { estado: "em_transito", dados: {} };
    case "DELIVERY_CONCLUDED":
      return { estado: "concluida", dados: {} };
    case "DELIVERY_CANCELLED":
    case "DELIVERY_CANCELLATION_REQUEST_ACCEPTED":
      return { estado: "cancelada", dados: {} };
    case "DELIVERY_CANCELLATION_REQUESTED":
      return { estado: "cancelando", dados: {} };
    case "DELIVERY_CANCELLATION_REQUEST_REJECTED":
      return { estado: "cancelamento_recusado", dados: {} };
    default:
      return null;
  }
}

const ORDEM = ["solicitando", "solicitada", "motorista_atribuido", "em_transito", "concluida"];

/** Eventos chegam fora de ordem (e REQUEST_DRIVER_SUCCESS vem depois de ASSIGN_DRIVER às vezes): o andamento nunca volta. */
export function aplicarEfeito(atual: DadosIfoodPlataforma, ef: EfeitoPlataforma, quando: string): DadosIfoodPlataforma {
  const i = (e?: string) => (e ? ORDEM.indexOf(e) : -1);
  const recuaria = ef.estado !== null && i(ef.estado) >= 0 && i(ef.estado) < i(atual.estado);
  const mudaEstado = ef.estado !== null && atual.estado !== "concluida" && !recuaria;
  return { ...atual, ...ef.dados, ...(mudaEstado ? { estado: ef.estado as string } : {}), atualizado_em: quando };
}
