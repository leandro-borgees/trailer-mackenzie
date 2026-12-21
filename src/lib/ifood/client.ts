import type { ConexaoId } from "@/lib/integracoes/conexoes";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { getAccessToken, getAccessTokenDaAutorizacao } from "./auth";
import { ErroIfood, IFOOD_BASE_URL } from "./config";

function detalheDoErro(texto: string, retryAfter: string | null) {
  let corpo: { code?: unknown; message?: unknown; error?: { code?: unknown; message?: unknown } } = {};
  try {
    corpo = JSON.parse(texto);
  } catch {}
  const e = corpo?.error ?? corpo;
  const texto_ = (v: unknown) => (typeof v === "string" ? v : undefined);
  // `bruto`: corpo do erro (cortado) para o iFood dizer QUAL campo recusou; nunca contém dado do cliente
  return { code: texto_(e?.code), message: texto_(e?.message), esperaSegundos: Number(retryAfter) || undefined, bruto: texto.slice(0, 600) };
}

/** Chamada à API do iFood com um token já resolvido. Só servidor.
 * Respostas sem corpo (204, ou 202 das ações) devolvem undefined. */
async function chamar<T>(token: string, caminho: string, init: RequestInit): Promise<T> {
  const resposta = await fetch(`${IFOOD_BASE_URL}${caminho}`, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const texto = await resposta.text();
  if (!resposta.ok) {
    console.error("[ifood] falha em", caminho, resposta.status, texto);
    throw new ErroIfood(`O iFood respondeu com erro ${resposta.status}.`, 502, resposta.status, detalheDoErro(texto, resposta.headers.get("retry-after")));
  }
  return (texto ? JSON.parse(texto) : undefined) as T;
}

/** Chamada em nome de UMA conta (conexão): o token é o da autorização dela. */
export async function ifoodFetch<T = unknown>(conexao: ConexaoId, caminho: string, init: RequestInit = {}): Promise<T> {
  return chamar<T>(await getAccessToken(conexao), caminho, init);
}

/** Chamada em nome de uma AUTORIZAÇÃO (polling de várias contas de uma vez, listar as lojas do login). */
export async function ifoodFetchDaAutorizacao<T = unknown>(autorizacaoId: string, caminho: string, init: RequestInit = {}): Promise<T> {
  return chamar<T>(await getAccessTokenDaAutorizacao(autorizacaoId), caminho, init);
}

const json = (corpo: unknown, metodo: string): RequestInit => ({
  method: metodo,
  headers: { "Content-Type": "application/json" },
  body: corpo === undefined ? undefined : JSON.stringify(corpo),
});

export function ifoodPost<T = unknown>(conexao: ConexaoId, caminho: string, corpo?: unknown) {
  return ifoodFetch<T>(conexao, caminho, json(corpo, "POST"));
}

export function ifoodPostDaAutorizacao<T = unknown>(autorizacaoId: string, caminho: string, corpo?: unknown) {
  return ifoodFetchDaAutorizacao<T>(autorizacaoId, caminho, json(corpo, "POST"));
}

export function ifoodPut<T = unknown>(conexao: ConexaoId, caminho: string, corpo: unknown) {
  return ifoodFetch<T>(conexao, caminho, json(corpo, "PUT"));
}

export function ifoodPatch<T = unknown>(conexao: ConexaoId, caminho: string, corpo: unknown) {
  return ifoodFetch<T>(conexao, caminho, json(corpo, "PATCH"));
}

export interface MerchantIfood {
  id: string;
  name: string;
}

/** Lojas que o login (autorização) enxerga no iFood. */
export function listarMerchants(autorizacaoId: string) {
  return ifoodFetchDaAutorizacao<MerchantIfood[]>(autorizacaoId, "/merchant/v1.0/merchants");
}

/** Id da autorização de uma conta (pra quem precisa agrupar por login). */
export async function autorizacaoDaConexao(conexao: ConexaoId): Promise<string | null> {
  const { data } = await createServiceRoleClient().from("loja_integracoes").select("autorizacao_id").eq("id", conexao).maybeSingle();
  return (data?.autorizacao_id as string | null) ?? null;
}
