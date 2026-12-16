import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

// Ação sensível esperando o toque em "Confirmar". Só servidor: o token é assinado aqui e só a
// rota /api/assistente/confirmar o executa. `id` é de uso único (tabela agente_confirmacoes).
const VALIDADE_MS = 10 * 60 * 1000;

export interface AcaoAssinada {
  id: string;
  userId: string;
  lojaId: string;
  tipo: string;
  params: unknown;
  /** estado atual quando o cartão foi mostrado; se mudar, o Confirmar é recusado */
  antes: string;
  exp: number;
}

function assinar(corpo: string): string {
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!chave) throw new Error("SUPABASE_SERVICE_ROLE_KEY não configurada.");
  return createHmac("sha256", `assistente-acao:v1:${chave}`).update(corpo).digest("base64url");
}

export function assinarAcao(dados: Omit<AcaoAssinada, "id" | "exp">): string {
  const acao: AcaoAssinada = { ...dados, id: randomUUID(), exp: Date.now() + VALIDADE_MS };
  const corpo = Buffer.from(JSON.stringify(acao)).toString("base64url");
  return `${corpo}.${assinar(corpo)}`;
}

export function lerAcao(token: unknown): AcaoAssinada | null {
  if (typeof token !== "string") return null;
  const [corpo, assinatura, ...resto] = token.split(".");
  if (!corpo || !assinatura || resto.length > 0) return null;
  const esperada = Buffer.from(assinar(corpo));
  const recebida = Buffer.from(assinatura);
  if (esperada.length !== recebida.length || !timingSafeEqual(esperada, recebida)) return null;
  const dados = JSON.parse(Buffer.from(corpo, "base64url").toString()) as AcaoAssinada;
  return dados.exp > Date.now() ? dados : null;
}
