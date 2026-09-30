import { getAccessToken } from "./auth";
import { ErroIfood, IFOOD_BASE_URL } from "./config";

/** Chamada autenticada à API do iFood em nome de uma loja. Só servidor. */
export async function ifoodFetch<T = unknown>(lojaId: string, caminho: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken(lojaId);
  const resposta = await fetch(`${IFOOD_BASE_URL}${caminho}`, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!resposta.ok) {
    console.error("[ifood] falha em", caminho, resposta.status, await resposta.text());
    throw new ErroIfood(`O iFood respondeu com erro ${resposta.status}.`, 502);
  }
  if (resposta.status === 204) return undefined as T;
  return (await resposta.json()) as T;
}

export interface MerchantIfood {
  id: string;
  name: string;
}

export function listarMerchants(lojaId: string) {
  return ifoodFetch<MerchantIfood[]>(lojaId, "/merchant/v1.0/merchants");
}
