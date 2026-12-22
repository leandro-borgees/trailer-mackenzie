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

/** Cotação (valor, distância, prazo). Válida ~24 h. */
export async function cotarEntregaIfood(conexao: ConexaoId, merchantId: string, lat: number, lng: number): Promise<CotacaoResumida> {
  // HighDemand (frota saturada) vem como 400 e a doc manda repetir com espera crescente (1, 2, 4 s): 3 tentativas aqui
  // (o lojista está esperando na tela); passou disso, a mensagem "tente em alguns minutos" aparece.
  let bruto: unknown;
  for (let tentativa = 0; ; tentativa++) {
    try {
      bruto = await get<unknown>(conexao, `/merchants/${merchantId}/deliveryAvailabilities?latitude=${lat}&longitude=${lng}`);
      break;
    } catch (e) {
      const demanda = e instanceof ErroIfood && e.statusOrigem === 400 && e.detalhe?.code === "HighDemand";
      if (!demanda || tentativa >= 2) throw e;
      console.warn("[ifood-shipping] HighDemand na cotação, tentando de novo", tentativa + 1);
      await new Promise((r) => setTimeout(r, 1000 * 2 ** tentativa));
    }
  }
  const c = resumirCotacao(bruto);
  if (!c) throw new ErroIfood("Resposta de cotação do iFood em formato inesperado.", 502);
  return c;
}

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
  try {
    await post<void>(conexao, `/orders/${shipId}/cancel`, `${shipId}:cancelar`, { reason, cancellationCode: codigo });
  } catch (e) {
    // A doc mostra `cancellationCode` como número, mas a lista de motivos devolve o código como texto. Se o iFood recusar o
    // modelo (400), nada foi criado: tenta uma vez com o código em texto.
    if (!(e instanceof ErroIfood) || e.statusOrigem !== 400) throw e;
    await post<void>(conexao, `/orders/${shipId}/cancel`, `${shipId}:cancelar:texto`, { reason, cancellationCode: String(codigo) });
  }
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
