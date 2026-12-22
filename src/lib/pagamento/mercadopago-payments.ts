// Cobrança com comissão da plataforma: API de Payments (/v1/payments) com `application_fee` e o token OAuth do
// vendedor. A API de Orders (mercadopago.ts) não documenta comissão. Só é usada quando há comissão a cobrar.
// https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-api-payments/create-payment/post
import crypto from "node:crypto";
import type { CobrancaCartaoResultado, CobrancaPixResultado, CriarCobrancaInput } from "./tipos";
import { ErroPagamento } from "./tipos";

const BASE_URL = "https://api.mercadopago.com";

// o mínimo do Pix nesta API é 30 min; 31 dá folga pro relógio
export const VALIDADE_PIX_MINUTOS = 31;

/** Referência de pagamento é só dígitos; a de order começa com "ORD". É o formato, e não a env de hoje, que
 * diz por qual API consultar ou cancelar uma cobrança já feita. */
export const ehReferenciaDePagamento = (referencia: string) => /^\d+$/.test(referencia);

interface Pagamento {
  id: number | string;
  status?: string;
  status_detail?: string;
  point_of_interaction?: { transaction_data?: { qr_code?: string; qr_code_base64?: string } };
}

async function chamar(accessToken: string, method: "POST" | "PUT", caminho: string, corpo: unknown, chave?: string): Promise<Pagamento> {
  const resposta = await fetch(`${BASE_URL}${caminho}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "X-Idempotency-Key": chave ?? crypto.randomUUID(),
    },
    body: JSON.stringify(corpo),
  });
  const dados = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    console.error(`mercadopago ${caminho}: status ${resposta.status}`, JSON.stringify(dados));
    const causa = Array.isArray(dados?.cause) ? dados.cause[0] : null;
    const mensagem = [causa?.code, causa?.description].filter(Boolean).join(" — ") || dados?.message || dados?.error;
    throw new ErroPagamento(mensagem || `Mercado Pago recusou a requisição (status ${resposta.status}).`, resposta.status);
  }
  return dados as Pagamento;
}

function corpoBase(input: CriarCobrancaInput, comissaoCentavos: number) {
  const cpf = input.cliente.cpf.replace(/\D/g, "");
  return {
    transaction_amount: input.valorCentavos / 100,
    application_fee: comissaoCentavos / 100,
    description: `Pedido ${input.nomeLoja}`,
    external_reference: input.pedidoId,
    // marca os pagamentos deste caminho: o webhook ignora os que não têm
    metadata: { mv_comissao_centavos: comissaoCentavos },
    payer: { email: input.cliente.email, ...(cpf && { identification: { type: "CPF", number: cpf } }) },
  };
}

export async function criarPixComComissao(accessToken: string, input: CriarCobrancaInput, comissaoCentavos: number, agora = Date.now()): Promise<CobrancaPixResultado> {
  const resposta = await chamar(accessToken, "POST", "/v1/payments", {
    ...corpoBase(input, comissaoCentavos),
    payment_method_id: "pix",
    date_of_expiration: new Date(agora + VALIDADE_PIX_MINUTOS * 60_000).toISOString().replace("Z", "+00:00"),
  }, input.chaveIdempotencia);
  const pix = resposta.point_of_interaction?.transaction_data;
  if (!pix?.qr_code) {
    console.error("mercadopago: pagamento Pix sem qr_code", resposta.id);
    throw new ErroPagamento("Não foi possível gerar o código Pix. Tente de novo.");
  }
  return {
    tipo: "pix",
    referenciaGateway: String(resposta.id),
    qrCodeTexto: pix.qr_code,
    qrCodeImagemUrl: pix.qr_code_base64 ? `data:image/png;base64,${pix.qr_code_base64}` : null,
    validadeMinutos: VALIDADE_PIX_MINUTOS,
  };
}

export async function criarCartaoComComissao(accessToken: string, input: CriarCobrancaInput, comissaoCentavos: number): Promise<CobrancaCartaoResultado> {
  if (!input.cartao) throw new ErroPagamento("Dados do cartão ausentes.");
  if (!input.cartao.bandeira) throw new ErroPagamento("Bandeira do cartão ausente.");
  const base = corpoBase(input, comissaoCentavos);
  const resposta = await chamar(accessToken, "POST", "/v1/payments", {
    ...base,
    token: input.cartao.criptografado,
    installments: input.cartao.parcelas,
    payment_method_id: input.cartao.bandeira,
    // cartão salvo: o token é do customer da conta do vendedor
    ...(input.cartao.clienteId && { payer: { ...base.payer, type: "customer", id: input.cartao.clienteId } }),
  }, input.chaveIdempotencia);
  const status: CobrancaCartaoResultado["status"] =
    resposta.status === "approved" ? "aprovado" : resposta.status === "rejected" || resposta.status === "cancelled" ? "recusado" : "em_analise";
  return { tipo: "cartao", referenciaGateway: String(resposta.id), status, mensagem: resposta.status_detail ?? null };
}

/** Cancela um Pix ainda não pago. Não lança: quem decide é a consulta feita depois. */
export async function cancelarPagamentoMercadoPago(accessToken: string, id: string): Promise<void> {
  try {
    await chamar(accessToken, "PUT", `/v1/payments/${encodeURIComponent(id)}`, { status: "cancelled" });
  } catch (e) {
    console.error("mercadopago: não cancelei o pagamento", id, e instanceof Error ? e.message : e);
  }
}

/** Traduz o status de Payments para o vocabulário de Orders, que o WhatsApp já entende. */
export function comoOrder(p: { status?: string; status_detail?: string } | null) {
  if (!p) return null;
  const status = p.status === "rejected" ? "failed" : p.status === "cancelled" ? "canceled" : p.status;
  return { status, status_detail: p.status_detail };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Confere o pagamento buscado na API. Só devolve se é deste caminho, está aprovado, sem estorno e é o notificado. */
export function lerPagamentoAprovado(pagamento: unknown, id: string): { pedidoId: string; totalCentavos: number; recebedorId: string } | null {
  const p = (pagamento ?? {}) as Record<string, unknown>;
  if (String(p.id) !== id || p.status !== "approved" || p.currency_id !== "BRL") return null;
  if (typeof p.status_detail === "string" && p.status_detail.includes("refunded")) return null;
  if (!(p.metadata as { mv_comissao_centavos?: unknown } | null | undefined)?.mv_comissao_centavos) return null;
  if (typeof p.external_reference !== "string" || !UUID.test(p.external_reference)) return null;
  const total = Math.round(Number(p.transaction_amount) * 100);
  if (!Number.isFinite(total) || total <= 0 || !p.collector_id) return null;
  return { pedidoId: p.external_reference, totalCentavos: total, recebedorId: String(p.collector_id) };
}

/** Separa a taxa do Mercado Pago da comissão da plataforma (nunca soma as duas). null = ainda não dá pra saber. */
export function separarTaxas(pagamento: unknown): { taxa: number; comissao: number } | null {
  const p = (pagamento ?? {}) as {
    status?: string;
    transaction_amount?: unknown;
    fee_details?: Array<{ type?: string; amount?: unknown; fee_payer?: string }>;
    transaction_details?: { net_received_amount?: unknown };
    metadata?: { mv_comissao_centavos?: unknown };
  };
  if (p.status !== "approved") return null;
  const c = (v: unknown) => Math.round(Number(v) * 100) || 0;
  const taxas = Array.isArray(p.fee_details) ? p.fee_details : [];
  const daPlataforma = taxas.filter((f) => f.type === "application_fee");
  const doGateway = taxas.filter((f) => f.type !== "application_fee" && f.fee_payer !== "payer");
  const somar = (l: typeof taxas) => l.reduce((s, f) => s + c(f.amount), 0);
  const liquido = c(p.transaction_details?.net_received_amount);
  const descontado = liquido > 0 ? c(p.transaction_amount) - liquido : null;
  let taxa: number;
  let comissao: number;
  if (daPlataforma.length) {
    comissao = somar(daPlataforma);
    if (doGateway.length) taxa = somar(doGateway);
    else if (descontado !== null) taxa = descontado - comissao;
    else return null;
  } else if (doGateway.length) {
    // sem a linha da comissão só vale o que de fato saiu da conta, nunca o que pedimos
    if (descontado === null) return null;
    taxa = somar(doGateway);
    comissao = Math.max(0, descontado - taxa);
  } else {
    if (descontado === null) return null;
    comissao = Math.min(descontado, Number(p.metadata?.mv_comissao_centavos) || 0);
    taxa = descontado - comissao;
  }
  return { taxa: Math.max(0, taxa) / 100, comissao: comissao / 100 };
}
