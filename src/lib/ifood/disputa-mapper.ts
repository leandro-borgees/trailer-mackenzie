// Eventos de negociação (handshake) do iFood -> disputa do Trailler. Puro e
// tolerante. ⚠️ Formato conferido só pela documentação: o evento HSD
// (HANDSHAKE_DISPUTE) traz `metadata` com disputeId, action, handshakeType,
// message, expiresAt, timeoutAction e possíveis alternatives; o HSS
// (HANDSHAKE_SETTLEMENT) traz o desfecho. Validar contra um caso real.

type Json = Record<string, unknown>;

const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): Json[] => (Array.isArray(v) ? v.map(obj) : []);
const txt = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);

/** expiresAt pode vir em ISO ou em epoch (s/ms): devolve ISO ou null. */
function paraIso(v: unknown): string | null {
  if (typeof v === "number" && Number.isFinite(v)) {
    const ms = v < 1e12 ? v * 1000 : v;
    return new Date(ms).toISOString();
  }
  const t = txt(v);
  if (!t) return null;
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export interface ItemDisputa {
  /** id do item (ou da opção) NO PEDIDO: bate com pedido_itens.origem_item_id (item) ou opcoes[].id_externo (complemento) */
  id: string | null;
  quantidade: number;
  motivo: string | null;
  nivel: "item" | "complemento";
}

export interface DisputaRegistro {
  disputa_id: string;
  pedido_origem_id: string;
  acao: string | null;
  tipo: string | null;
  mensagem: string | null;
  expira_em: string | null;
  acao_timeout: string | null;
  alternativas: unknown[] | null;
  /** só em cancelamento PARCIAL: quais itens/complementos o cliente quer cancelar (PARTIAL_CANCELLATION) */
  itens: ItemDisputa[] | null;
}

/** metadata.metadata.item / metadata.metadata.garnishItems (doc do iFood, Plataforma de negociação):
 * a chave "metadata" aparece duas vezes, uma vez por fora (dados gerais) e uma vez por dentro (cancelamento parcial). */
function extrairItens(meta: Json): ItemDisputa[] | null {
  const interno = obj(meta.metadata);
  const doNivel = (nivel: ItemDisputa["nivel"]) => (bruto: Json) => ({
    id: txt(bruto.id) ?? txt(bruto.uniqueId),
    quantidade: Math.max(1, Math.round(num(bruto.quantity)) || 1),
    motivo: txt(bruto.reason),
    nivel,
  });
  const itens = [...arr(interno.item).map(doNivel("item")), ...arr(interno.garnishItems).map(doNivel("complemento"))];
  return itens.length ? itens : null;
}

export function mapearDisputa(evento: unknown): DisputaRegistro | null {
  const e = obj(evento);
  const pedido = txt(e.orderId);
  const meta = obj(e.metadata);
  const id = txt(meta.disputeId) ?? txt(meta.dispute_id);
  if (!pedido || !id) return null;

  return {
    disputa_id: id,
    pedido_origem_id: pedido,
    acao: txt(meta.action),
    tipo: txt(meta.handshakeType),
    mensagem: txt(meta.message),
    expira_em: paraIso(meta.expiresAt),
    acao_timeout: txt(meta.timeoutAction),
    alternativas: Array.isArray(meta.alternatives) ? meta.alternatives : null,
    itens: extrairItens(meta),
  };
}

export type StatusFechamento = "aceita" | "recusada" | "expirada" | "encerrada";

/** Evento HSS: id da disputa e o desfecho que o iFood informa. */
export function mapearFechamento(evento: unknown): { disputa_id: string; status: StatusFechamento } | null {
  const e = obj(evento);
  const meta = obj(e.metadata);
  const id = txt(meta.disputeId) ?? txt(meta.dispute_id);
  if (!id) return null;

  const bruto = (txt(meta.status) ?? txt(meta.settlementStatus) ?? "").toUpperCase();
  const status: StatusFechamento =
    bruto === "ACCEPTED" ? "aceita" : bruto === "REJECTED" ? "recusada" : bruto === "EXPIRED" || bruto === "TIMEOUT" ? "expirada" : "encerrada";
  return { disputa_id: id, status };
}
