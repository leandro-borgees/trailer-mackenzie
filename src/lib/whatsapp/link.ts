// Link do cartão: pedido + validade, assinados no servidor (mesmo padrão do convite de lojista). Sem tabela.
import { createHmac, timingSafeEqual } from "node:crypto";

export const VALIDADE_LINK_MS = 60 * 60 * 1000;

function assinar(corpo: string): string {
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!chave) throw new Error("SUPABASE_SERVICE_ROLE_KEY não configurada.");
  return createHmac("sha256", `whatsapp-pagar:v1:${chave}`).update(corpo).digest("base64url");
}

export function criarTokenPagamento(pedidoId: string, exp = Date.now() + VALIDADE_LINK_MS): string {
  const corpo = Buffer.from(JSON.stringify({ p: pedidoId, exp })).toString("base64url");
  return `${corpo}.${assinar(corpo)}`;
}

/** Devolve o pedido, ou null se o link é inválido ou venceu. */
export function lerTokenPagamento(token: unknown): string | null {
  if (typeof token !== "string") return null;
  const [corpo, assinatura, ...resto] = token.split(".");
  if (!corpo || !assinatura || resto.length) return null;
  const esperada = Buffer.from(assinar(corpo));
  const recebida = Buffer.from(assinatura);
  if (esperada.length !== recebida.length || !timingSafeEqual(esperada, recebida)) return null;
  const d = JSON.parse(Buffer.from(corpo, "base64url").toString()) as { p: string; exp: number };
  return d.exp > Date.now() ? d.p : null;
}
