import { createHmac, timingSafeEqual } from "node:crypto";

// Convite de lojista sem tabela: o link carrega loja + e-mail + validade, assinados no servidor.
// Só servidor (usa a service role key como base do segredo).
const VALIDADE_MS = 7 * 24 * 60 * 60 * 1000;

export interface Convite {
  lojaId: string;
  email: string;
  exp: number;
  /** quem convida a equipe (não o super admin) escolhe o papel; ausente = 'dono' (convite de lojista de sempre) */
  papel?: "dono" | "gerente" | "atendente" | "operador";
}

function assinar(corpo: string): string {
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!chave) throw new Error("SUPABASE_SERVICE_ROLE_KEY não configurada.");
  return createHmac("sha256", `convite-lojista:v1:${chave}`).update(corpo).digest("base64url");
}

export function criarTokenConvite(lojaId: string, email: string, papel?: "dono" | "gerente" | "atendente" | "operador"): string {
  const dados: Convite = { lojaId, email, exp: Date.now() + VALIDADE_MS, ...(papel ? { papel } : {}) };
  const corpo = Buffer.from(JSON.stringify(dados)).toString("base64url");
  return `${corpo}.${assinar(corpo)}`;
}

export function lerTokenConvite(token: unknown): Convite | null {
  if (typeof token !== "string") return null;
  const [corpo, assinatura, ...resto] = token.split(".");
  if (!corpo || !assinatura || resto.length > 0) return null;
  const esperada = Buffer.from(assinar(corpo));
  const recebida = Buffer.from(assinatura);
  if (esperada.length !== recebida.length || !timingSafeEqual(esperada, recebida)) return null;
  const dados = JSON.parse(Buffer.from(corpo, "base64url").toString()) as Convite;
  return dados.exp > Date.now() ? dados : null;
}
