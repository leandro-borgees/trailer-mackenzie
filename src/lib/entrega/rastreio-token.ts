import { createHmac, timingSafeEqual } from "node:crypto";

// Link do entregador sem tabela nem login: pedido + validade, assinados no servidor.
// O link só tem efeito enquanto o pedido está "a_caminho" (conferido em registrar_posicao_entrega).
const VALIDADE_MS = 12 * 60 * 60 * 1000;

function assinar(corpo: string): string {
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!chave) throw new Error("SUPABASE_SERVICE_ROLE_KEY não configurada.");
  return createHmac("sha256", `rastreio-entrega:v1:${chave}`).update(corpo).digest("base64url");
}

export function criarTokenRastreio(pedidoId: string): string {
  const corpo = Buffer.from(JSON.stringify({ p: pedidoId, exp: Date.now() + VALIDADE_MS })).toString("base64url");
  return `${corpo}.${assinar(corpo)}`;
}

/** Id do pedido, ou null se o token é inválido ou venceu. */
export function lerTokenRastreio(token: unknown): string | null {
  if (typeof token !== "string") return null;
  const [corpo, assinatura, ...resto] = token.split(".");
  if (!corpo || !assinatura || resto.length > 0) return null;
  const esperada = Buffer.from(assinar(corpo));
  const recebida = Buffer.from(assinatura);
  if (esperada.length !== recebida.length || !timingSafeEqual(esperada, recebida)) return null;
  const dados = JSON.parse(Buffer.from(corpo, "base64url").toString()) as { p: string; exp: number };
  return dados.exp > Date.now() ? dados.p : null;
}
