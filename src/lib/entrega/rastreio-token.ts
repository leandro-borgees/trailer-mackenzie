import { createHmac, timingSafeEqual } from "node:crypto";

// Link do entregador sem tabela nem login: pedido + validade, assinados no servidor.
// O link só tem efeito enquanto o pedido está "a_caminho" (conferido em registrar_posicao_entrega).
const VALIDADE_MS = 12 * 60 * 60 * 1000;

// escopo separado por link: o do cliente só lê, o do entregador envia posição e conclui
type Escopo = "entrega" | "acompanhar";
const VALIDADE_CLIENTE_MS = 24 * 60 * 60 * 1000;

function assinar(corpo: string, escopo: Escopo): string {
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!chave) throw new Error("SUPABASE_SERVICE_ROLE_KEY não configurada.");
  const prefixo = escopo === "entrega" ? "rastreio-entrega:v1" : "acompanhar:v1";
  return createHmac("sha256", `${prefixo}:${chave}`).update(corpo).digest("base64url");
}

function criar(pedidoId: string, escopo: Escopo, validade: number): string {
  const corpo = Buffer.from(JSON.stringify({ p: pedidoId, exp: Date.now() + validade })).toString("base64url");
  return `${corpo}.${assinar(corpo, escopo)}`;
}

function ler(token: unknown, escopo: Escopo): string | null {
  if (typeof token !== "string") return null;
  const [corpo, assinatura, ...resto] = token.split(".");
  if (!corpo || !assinatura || resto.length > 0) return null;
  const esperada = Buffer.from(assinar(corpo, escopo));
  const recebida = Buffer.from(assinatura);
  if (esperada.length !== recebida.length || !timingSafeEqual(esperada, recebida)) return null;
  const dados = JSON.parse(Buffer.from(corpo, "base64url").toString()) as { p: string; exp: number };
  return dados.exp > Date.now() ? dados.p : null;
}

export const criarTokenRastreio = (pedidoId: string) => criar(pedidoId, "entrega", VALIDADE_MS);
/** Id do pedido, ou null se o token é inválido, venceu ou é de outro escopo. */
export const lerTokenRastreio = (token: unknown) => ler(token, "entrega");
export const criarTokenCliente = (pedidoId: string) => criar(pedidoId, "acompanhar", VALIDADE_CLIENTE_MS);
export const lerTokenCliente = (token: unknown) => ler(token, "acompanhar");
