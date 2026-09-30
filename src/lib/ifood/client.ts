import { getAccessToken } from "./auth";
import { ErroIfood, IFOOD_BASE_URL } from "./config";

/** Chamada autenticada à API do iFood em nome de uma loja. Só servidor.
 * Respostas sem corpo (204, ou 202 das ações) devolvem undefined. */
export async function ifoodFetch<T = unknown>(lojaId: string, caminho: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken(lojaId);
  const resposta = await fetch(`${IFOOD_BASE_URL}${caminho}`, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const texto = await resposta.text();
  if (!resposta.ok) {
    console.error("[ifood] falha em", caminho, resposta.status, texto);
    throw new ErroIfood(`O iFood respondeu com erro ${resposta.status}.`, 502, resposta.status);
  }
  return (texto ? JSON.parse(texto) : undefined) as T;
}

export function ifoodPost<T = unknown>(lojaId: string, caminho: string, corpo?: unknown) {
  return ifoodFetch<T>(lojaId, caminho, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
}

export function ifoodPatch<T = unknown>(lojaId: string, caminho: string, corpo: unknown) {
  return ifoodFetch<T>(lojaId, caminho, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
  });
}

export interface MerchantIfood {
  id: string;
  name: string;
}

export function listarMerchants(lojaId: string) {
  return ifoodFetch<MerchantIfood[]>(lojaId, "/merchant/v1.0/merchants");
}
