// Eventos de negociação (handshake) do iFood -> disputa do Trailler. Puro e
// tolerante. ⚠️ Formato conferido só pela documentação: o evento HSD
// (HANDSHAKE_DISPUTE) traz `metadata` com disputeId, action, handshakeType,
// message, expiresAt, timeoutAction e possíveis alternatives; o HSS
// (HANDSHAKE_SETTLEMENT) traz o desfecho. Validar contra um caso real.

type Json = Record<string, unknown>;

const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const txt = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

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

export interface DisputaRegistro {
  disputa_id: string;
  pedido_origem_id: string;
  acao: string | null;
  tipo: string | null;
  mensagem: string | null;
  expira_em: string | null;
  acao_timeout: string | null;
  alternativas: unknown[] | null;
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
