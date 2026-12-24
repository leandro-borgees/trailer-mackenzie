// O que o Mercado Pago diz hoje de uma cobrança já criada. Só servidor. Nunca decide pelo relógio.
import { cancelarOrderMercadoPago } from "./mercadopago";
import { cancelarPagamentoMercadoPago, ehReferenciaDePagamento } from "./mercadopago-payments";
import { consultarMercadoPago } from "./mp-conexao";

export type Situacao =
  | { estado: "pagavel"; qrCodeTexto: string; qrCodeImagemUrl: string | null; totalCentavos: number }
  | { estado: "paga" | "morta" | "analise" | "desconhecida" };

interface Resposta {
  status?: string;
  status_detail?: string;
  total_amount?: unknown;
  transaction_amount?: unknown;
  point_of_interaction?: { transaction_data?: { qr_code?: string; qr_code_base64?: string } };
  transactions?: { payments?: Array<{ status?: string; status_detail?: string; payment_method?: { qr_code?: string; qr_code_base64?: string } }> };
}

const PAGAS = new Set(["processed", "accredited", "approved", "refunded", "charged_back", "partially_refunded"]);
const MORTAS = new Set(["canceled", "cancelled", "failed", "rejected", "expired"]);
const EM_ANALISE = new Set(["in_process", "processing", "in_review", "in_mediation", "authorized"]);

/** Serve pra order (API de Orders) e pra payment (API de Payments). */
export function classificarCobranca(dados: unknown): Situacao {
  const r = (dados ?? {}) as Resposta;
  const status = r.status ?? "";
  if (PAGAS.has(status)) return { estado: "paga" };
  if (MORTAS.has(status) || r.status_detail === "expired") return { estado: "morta" };
  if (EM_ANALISE.has(status)) return { estado: "analise" };
  const qr = r.transactions?.payments?.[0]?.payment_method ?? r.point_of_interaction?.transaction_data;
  if ((status === "pending" || status === "action_required" || status === "created") && qr?.qr_code) {
    return {
      estado: "pagavel",
      qrCodeTexto: qr.qr_code,
      qrCodeImagemUrl: qr.qr_code_base64 ? `data:image/png;base64,${qr.qr_code_base64}` : null,
      totalCentavos: Math.round(Number(r.total_amount ?? r.transaction_amount) * 100),
    };
  }
  return { estado: "desconhecida" };
}

export async function consultarCobranca(token: string, referencia: string): Promise<Situacao> {
  const caminho = ehReferenciaDePagamento(referencia) ? `/v1/payments/${referencia}` : `/v1/orders/${encodeURIComponent(referencia)}`;
  const r = await consultarMercadoPago(token, caminho).catch(() => null);
  return r?.dados ? classificarCobranca(r.dados) : { estado: "desconhecida" };
}

/** Cancela e confere: só é true quando o Mercado Pago confirma que não dá mais pra pagar. */
export async function matarCobranca(token: string, referencia: string): Promise<boolean> {
  if (ehReferenciaDePagamento(referencia)) await cancelarPagamentoMercadoPago(token, referencia);
  else await cancelarOrderMercadoPago(token, referencia);
  return (await consultarCobranca(token, referencia)).estado === "morta";
}

/** Pedido sem referência guardada: existe no Mercado Pago algum pagamento dele que ainda vale? null = não sei. */
export async function temPagamentoVivo(token: string, pedidoId: string): Promise<boolean | null> {
  const r = await consultarMercadoPago(token, `/v1/payments/search?external_reference=${encodeURIComponent(pedidoId)}`).catch(() => null);
  const lista = (r?.dados as { results?: Array<{ status?: string }> } | null | undefined)?.results;
  return Array.isArray(lista) ? lista.some((p) => !MORTAS.has(p.status ?? "")) : null;
}
