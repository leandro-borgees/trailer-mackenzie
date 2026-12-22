// Partes puras da conexão OAuth com o Mercado Pago (sem rede nem banco, testadas em mp-oauth.test.ts).
// https://www.mercadopago.com.br/developers/pt/docs/security/oauth/creation
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const REDIRECT_URI = "https://trailer-mackenzie.vercel.app/api/integracoes/mercadopago/callback";
export const VALIDADE_STATE_MS = 10 * 60 * 1000; // o code do Mercado Pago também vale 10 min

const DIA_MS = 24 * 60 * 60 * 1000;
/** Na hora do pagamento só renova quando falta pouco; a rotina diária renova bem antes. */
export const RENOVAR_SOB_DEMANDA_MS = 30 * DIA_MS;
export const RENOVAR_NA_ROTINA_MS = 150 * DIA_MS;

export const gerarVerifier = () => randomBytes(48).toString("base64url"); // 64 caracteres (43 a 128)
export const desafioS256 = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

export interface DadosState {
  n: string; // nonce (chave do registro de uso único)
  l: string; // loja
  u: string; // admin que começou a conexão
  exp: number;
}

const assinar = (corpo: string, segredo: string) =>
  createHmac("sha256", `mp-oauth:v1:${segredo}`).update(corpo).digest("base64url");

export function criarState(dados: DadosState, segredo: string): string {
  const corpo = Buffer.from(JSON.stringify(dados)).toString("base64url");
  return `${corpo}.${assinar(corpo, segredo)}`;
}

export function lerState(state: string | null, segredo: string, agora = Date.now()): DadosState | null {
  if (!state || !segredo) return null;
  const [corpo, assinatura, ...resto] = state.split(".");
  if (!corpo || !assinatura || resto.length > 0) return null;
  const esperada = Buffer.from(assinar(corpo, segredo));
  const recebida = Buffer.from(assinatura);
  if (esperada.length !== recebida.length || !timingSafeEqual(esperada, recebida)) return null;
  const dados = JSON.parse(Buffer.from(corpo, "base64url").toString()) as DadosState;
  return dados.exp > agora ? dados : null;
}

export function urlAutorizacao(clientId: string, state: string, verifier: string): string {
  const url = new URL("https://auth.mercadopago.com/authorization");
  url.search = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    platform_id: "mp",
    state,
    redirect_uri: REDIRECT_URI,
    code_challenge: desafioS256(verifier),
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

export interface TokensMercadoPago {
  accessToken: string;
  refreshToken: string;
  publicKey: string | null;
  userId: string | null;
  expiraEm: string;
}

/** Resposta de /oauth/token. Sem access ou refresh token não serve: devolve null. */
export function lerTokens(resposta: unknown, agora = Date.now()): TokensMercadoPago | null {
  const r = (resposta ?? {}) as Record<string, unknown>;
  const segundos = Number(r.expires_in);
  if (typeof r.access_token !== "string" || !r.access_token) return null;
  if (typeof r.refresh_token !== "string" || !r.refresh_token) return null;
  if (!Number.isFinite(segundos) || segundos <= 0) return null;
  return {
    accessToken: r.access_token,
    refreshToken: r.refresh_token,
    publicKey: typeof r.public_key === "string" && r.public_key ? r.public_key : null,
    userId: r.user_id ? String(r.user_id) : null,
    expiraEm: new Date(agora + segundos * 1000).toISOString(),
  };
}

/** A migration ainda não foi aplicada? (Postgres 42P01; PostgREST PGRST205.) Só esse caso vale como "não conectada". */
export const tabelaAusente = (erro: { code?: string } | null | undefined) =>
  erro?.code === "42P01" || erro?.code === "PGRST205";

export const tokenVencido = (expiraEm: string, agora = Date.now()) => new Date(expiraEm).getTime() <= agora;
export const precisaRenovar = (expiraEm: string, folgaMs: number, agora = Date.now()) =>
  new Date(expiraEm).getTime() - agora < folgaMs;

/** A loja tem o mínimo pra cobrar E confirmar? Conectada por OAuth, a public key tem que ser a da mesma conta do
 * token e quem valida o webhook é o segredo do app; sem conexão, vale a regra antiga (segredo da própria loja). */
export function podeReceber(c: {
  publicKey: string | null;
  accessToken: string | null;
  webhookSecretLoja: string | null;
  conexao: { publicKey: string } | null;
  webhookSecretApp: string | undefined;
}): boolean {
  if (!c.publicKey || !c.accessToken) return false;
  if (c.conexao) return c.publicKey === c.conexao.publicKey && Boolean(c.webhookSecretApp);
  return Boolean(c.webhookSecretLoja);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ehUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/** Só eventos de Orders: um aviso de `payment` traz id de pagamento, que não é uma order. */
export const avisoDeOrder = (a: { type?: string; action?: string }) =>
  a.type === "order" || Boolean(a.action?.startsWith("order."));

/** Confere a order buscada na API (não o corpo do webhook). `pedidoId` só sai se ela está paga e é a notificada. */
export function lerOrderAprovada(order: unknown, orderId: string): { pedidoId: string; totalCentavos: number } | null {
  const o = (order ?? {}) as Record<string, unknown>;
  if (typeof o.id !== "string" || o.id.toLowerCase() !== orderId.toLowerCase()) return null;
  if (o.status !== "processed" && o.status !== "accredited") return null;
  if (typeof o.status_detail === "string" && o.status_detail.includes("refunded")) return null;
  if (typeof o.external_reference !== "string" || !UUID.test(o.external_reference)) return null;
  const total = Math.round(Number(o.total_amount) * 100);
  if (!Number.isFinite(total) || total <= 0) return null;
  return { pedidoId: o.external_reference, totalCentavos: total };
}

/** `total_amount` da order é o valor cobrado sem juros de parcelamento: tem que bater com o pedido. */
export const valorConfere = (totalCentavos: number, valorPedido: number | string) =>
  Math.round(Number(valorPedido) * 100) === totalCentavos;
