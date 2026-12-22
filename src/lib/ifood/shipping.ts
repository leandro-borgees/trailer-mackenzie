// Shipping do iFood (pedido fora da plataforma / Sob Demanda): chamadas à API. Só servidor.
// Critérios de homologação aplicados aqui: retry com espera crescente SÓ em 5xx/timeout/429 curto (nunca 4xx),
// idempotency-key nas operações que mudam estado, e log de cada falha (client.ts registra o corpo do erro).
import type { ConexaoId } from "@/lib/integracoes/conexoes";
import { ifoodFetch } from "./client";
import { repetirSeTemporario } from "./repetir";
import { resumirCotacao, type CorpoPedidoExterno, type CotacaoResumida } from "./shipping-corpo";
import { ErroIfood } from "./config";

const BASE = "/shipping/v1.0";

/** Cabeçalho de idempotência. O nome oficial não aparece nos exemplos da doc: mandamos as duas grafias (a que o iFood
 * não usar é ignorada). A mesma chave repetida não cria a operação duas vezes. */
const idem = (chave: string): Record<string, string> => ({ "Content-Type": "application/json", "x-idempotency-key": chave, "idempotency-key": chave });

function post<T>(conexao: ConexaoId, caminho: string, chave: string, corpo?: unknown) {
  return repetirSeTemporario(() => ifoodFetch<T>(conexao, `${BASE}${caminho}`, { method: "POST", headers: idem(chave), body: corpo === undefined ? undefined : JSON.stringify(corpo) }));
}

const get = <T>(conexao: ConexaoId, caminho: string) => repetirSeTemporario(() => ifoodFetch<T>(conexao, `${BASE}${caminho}`));

/** GET com repetição para `HighDemand` (frota saturada, vem como 400): a doc manda esperar 1, 2, 4 s; 3 tentativas (o lojista está esperando na tela). */
async function getComDemanda(conexao: ConexaoId, caminho: string): Promise<unknown> {
  for (let tentativa = 0; ; tentativa++) {
    try {
      return await get<unknown>(conexao, caminho);
    } catch (e) {
      const demanda = e instanceof ErroIfood && e.statusOrigem === 400 && e.detalhe?.code === "HighDemand";
      if (!demanda || tentativa >= 2) throw e;
      console.warn("[ifood-shipping] HighDemand na cotação, tentando de novo", tentativa + 1);
      await new Promise((r) => setTimeout(r, 1000 * 2 ** tentativa));
    }
  }
}

/** Cotação (valor, distância, prazo). Válida ~24 h. */
export async function cotarEntregaIfood(conexao: ConexaoId, merchantId: string, lat: number, lng: number): Promise<CotacaoResumida> {
  const c = resumirCotacao(await getComDemanda(conexao, `/merchants/${merchantId}/deliveryAvailabilities?latitude=${lat}&longitude=${lng}`));
  if (!c) throw new ErroIfood("Resposta de cotação do iFood em formato inesperado.", 502);
  return c;
}

/** Cotação de pedido que já existe no iFood (na plataforma): o iFood sabe o endereço, só precisa do id do pedido. */
export async function cotarPedidoNaPlataforma(conexao: ConexaoId, orderId: string): Promise<CotacaoResumida> {
  const c = resumirCotacao(await getComDemanda(conexao, `/orders/${orderId}/deliveryAvailabilities`));
  if (!c) throw new ErroIfood("Resposta de cotação do iFood em formato inesperado.", 502);
  return c;
}

/** Pede o entregador (assíncrono: 202 e depois o evento REQUEST_DRIVER_SUCCESS/FAILED). A chave inclui a cotação: repetir não pede duas vezes. */
export const solicitarEntregadorNaPlataforma = (conexao: ConexaoId, orderId: string, quoteId: string) =>
  post<void>(conexao, `/orders/${orderId}/requestDriver`, `${orderId}:${quoteId}:solicitar`, { quoteId });

/** Cancela o pedido de entregador sem cancelar o pedido. Só vale antes de o entregador aceitar (sem taxa). */
export const cancelarSolicitacaoNaPlataforma = (conexao: ConexaoId, orderId: string, chave: string) =>
  post<void>(conexao, `/orders/${orderId}/cancelRequestDriver`, `${orderId}:cancelar-solicitacao:${chave}`);

export interface PedidoExternoCriado {
  id: string;
  trackingUrl: string | null;
}

/** Registra o pedido e chama o entregador. `chave` identifica ESTA tentativa (pedido + cotação): repetir não cria outro. */
export async function registrarPedidoExterno(conexao: ConexaoId, merchantId: string, corpo: CorpoPedidoExterno, chave: string): Promise<PedidoExternoCriado> {
  const r = await post<{ id?: unknown; trackingUrl?: unknown }>(conexao, `/merchants/${merchantId}/orders`, chave, corpo);
  if (!r || typeof r.id !== "string") throw new ErroIfood("O iFood não devolveu o id do pedido de entrega.", 502);
  return { id: r.id, trackingUrl: typeof r.trackingUrl === "string" ? r.trackingUrl : null };
}

export interface MotivoCancelamentoEntrega {
  codigo: string;
  descricao: string;
}

/** Motivos válidos para ESTE pedido (nunca fixos). Lista vazia = não dá mais para cancelar (204). */
export async function motivosCancelamentoEntrega(conexao: ConexaoId, shipId: string): Promise<MotivoCancelamentoEntrega[]> {
  const r = await get<{ cancelCodeId?: unknown; description?: unknown }[] | undefined>(conexao, `/orders/${shipId}/cancellationReasons`);
  return (r ?? []).flatMap((m) => (m && (typeof m.cancelCodeId === "string" || typeof m.cancelCodeId === "number") ? [{ codigo: String(m.cancelCodeId), descricao: typeof m.description === "string" ? m.description : String(m.cancelCodeId) }] : []));
}

export async function cancelarEntregaIfood(conexao: ConexaoId, shipId: string, codigo: number, motivo: string) {
  const reason = motivo.slice(0, 200);
  // O iFood confirmou (chamado de homologação, 22/12/2026) que `cancellationCode` vai como TEXTO, ao contrário do exemplo da doc.
  await post<void>(conexao, `/orders/${shipId}/cancel`, `${shipId}:cancelar`, { reason, cancellationCode: String(codigo) });
}

export const confirmarEnderecoEntrega = (conexao: ConexaoId, shipId: string) => post<void>(conexao, `/orders/${shipId}/userConfirmAddress`, `${shipId}:confirmar-endereco`);

/** `versao` muda a chave a cada mudança de endereço do mesmo pedido (cada pedido do cliente é uma operação nova). */
export const aceitarMudancaEndereco = (conexao: ConexaoId, shipId: string, versao: string) => post<void>(conexao, `/orders/${shipId}/acceptDeliveryAddressChange`, `${shipId}:aceitar:${versao}`);
export const negarMudancaEndereco = (conexao: ConexaoId, shipId: string, versao: string) => post<void>(conexao, `/orders/${shipId}/denyDeliveryAddressChange`, `${shipId}:negar:${versao}`);

export interface RastreioEntrega {
  latitude: number | null;
  longitude: number | null;
  entregaPrevistaEm: string | null;
}

/** Localização do entregador. 404 antes do `ASSIGN_DRIVER` = ainda sem entregador (null). */
export async function rastrearEntregaIfood(conexao: ConexaoId, shipId: string): Promise<RastreioEntrega | null> {
  try {
    const r = await get<{ latitude?: unknown; longitude?: unknown; expectedDelivery?: unknown }>(conexao, `/orders/${shipId}/tracking`);
    const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    return { latitude: n(r?.latitude), longitude: n(r?.longitude), entregaPrevistaEm: typeof r?.expectedDelivery === "string" ? r.expectedDelivery : null };
  } catch (e) {
    if (e instanceof ErroIfood && e.statusOrigem === 404) return null;
    throw e;
  }
}

export type NivelConfianca = "LOW" | "MODERATE" | "HIGH" | "VERY_HIGH";

export async function nivelConfiancaEntrega(conexao: ConexaoId, shipId: string): Promise<NivelConfianca | null> {
  try {
    const r = await get<{ score?: unknown }>(conexao, `/orders/${shipId}/safeDelivery`);
    return r?.score === "LOW" || r?.score === "MODERATE" || r?.score === "HIGH" || r?.score === "VERY_HIGH" ? r.score : null;
  } catch (e) {
    if (e instanceof ErroIfood && (e.statusOrigem === 404 || e.statusOrigem === 400)) return null;
    throw e;
  }
}
