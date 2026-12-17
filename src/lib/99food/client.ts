import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { parseJson99 } from "./json";

const BASE = "https://openapi.99food.com";

export class Erro99 extends Error {
  constructor(
    message: string,
    public readonly errno?: number,
  ) {
    super(message);
    this.name = "Erro99";
  }
}

export function getCredenciais99() {
  const appId = process.env.FOOD99_APP_ID?.trim();
  const appSecret = process.env.FOOD99_APP_SECRET?.trim();
  if (!appId || !appSecret || !/^\d+$/.test(appId)) throw new Erro99("Integração 99Food não configurada no servidor.");
  return { appId, appSecret };
}

type Resposta = { errno?: number; errmsg?: string; data?: unknown };

async function chamar(url: string, init: RequestInit, rotulo: string): Promise<Resposta> {
  let resposta: Response;
  try {
    resposta = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(10_000) });
  } catch {
    // sem a URL na mensagem: nas chamadas de token o App Secret vai na query string.
    throw new Erro99(`99Food não respondeu (${rotulo}).`);
  }
  if (!resposta.ok) throw new Erro99(`99Food respondeu HTTP ${resposta.status} (${rotulo}).`);
  return parseJson99(await resposta.text()) as Resposta;
}

const TOKEN_INVALIDO = new Set([10100, 10101, 10102]);

function urlToken(acao: "get" | "refresh", appShopId: string) {
  const { appId, appSecret } = getCredenciais99();
  const q = new URLSearchParams({ app_id: appId, app_secret: appSecret, app_shop_id: appShopId });
  return `${BASE}/v1/auth/authtoken/${acao}?${q}`;
}

async function buscarToken(lojaId: string): Promise<string> {
  // renova antes de ler: loja recém-vinculada ainda não tem token, e `get` e `refresh`
  // aceitam só 1 chamada a cada 30 s cada um. Se o token atual ainda vale, o refresh falha e tudo bem.
  await chamar(urlToken("refresh", lojaId), { method: "GET" }, "renovar token").catch(() => null);
  const r = await chamar(urlToken("get", lojaId), { method: "GET" }, "token");
  if (r.errno === 10005) throw new Erro99("A 99Food pediu para esperar. Tente de novo em 30 segundos.", r.errno);
  const dados = (r.data ?? {}) as { auth_token?: string; token_expiration_time?: number };
  if (r.errno !== 0 || !dados.auth_token) {
    throw new Erro99(`99Food não liberou o acesso a esta loja (código ${r.errno ?? "?"}). Confira se a loja está vinculada ao app.`, r.errno);
  }
  const { error } = await createServiceRoleClient()
    .from("loja_integracoes_secretas")
    .upsert(
      {
        loja_id: lojaId,
        provedor: "99food",
        access_token: dados.auth_token,
        token_expira_em: dados.token_expiration_time ? new Date(dados.token_expiration_time * 1000).toISOString() : null,
      },
      { onConflict: "loja_id,provedor" },
    );
  if (error) console.error("[99food] não gravou o token", error.message);
  return dados.auth_token;
}

/** Token da loja: o guardado enquanto vale; senão pega (e renova) na 99Food.
 * O `app_shop_id` de cada loja na 99Food é o próprio id da loja aqui. */
export async function tokenDaLoja(lojaId: string, forcar = false): Promise<string> {
  if (!forcar) {
    const { data } = await createServiceRoleClient()
      .from("loja_integracoes_secretas")
      .select("access_token, token_expira_em")
      .eq("loja_id", lojaId)
      .eq("provedor", "99food")
      .maybeSingle();
    if (data?.access_token && (!data.token_expira_em || new Date(data.token_expira_em).getTime() > Date.now() + 60_000)) {
      return data.access_token as string;
    }
  }
  return buscarToken(lojaId);
}

async function comToken(lojaId: string, fazer: (token: string) => Promise<Resposta>, rotulo: string): Promise<unknown> {
  let r = await fazer(await tokenDaLoja(lojaId));
  if (r.errno !== undefined && TOKEN_INVALIDO.has(r.errno)) r = await fazer(await tokenDaLoja(lojaId, true));
  if (r.errno !== 0) throw new Erro99(`99Food recusou (${rotulo}): ${r.errmsg || "erro"} [${r.errno ?? "?"}]`, r.errno);
  return r.data;
}

/** POST de ação sobre um pedido. O `order_id` vai como número puro no JSON (é `long` na API),
 * por isso o corpo é montado à mão. */
export function acaoNoPedido(
  lojaId: string,
  caminho: string,
  orderId: string,
  extra: Record<string, string | number> = {},
): Promise<unknown> {
  if (!/^\d+$/.test(orderId)) throw new Erro99("Id de pedido inválido.");
  return comToken(
    lojaId,
    (token) => {
      const resto = JSON.stringify({ auth_token: token, ...extra });
      return chamar(
        `${BASE}${caminho}`,
        { method: "POST", headers: { "Content-Type": "application/json" }, body: `{"order_id":${orderId},${resto.slice(1)}` },
        caminho,
      );
    },
    caminho,
  );
}

export function detalheDoPedido(lojaId: string, orderId: string): Promise<unknown> {
  return comToken(
    lojaId,
    (token) => chamar(`${BASE}/v1/order/order/detail?${new URLSearchParams({ auth_token: token, order_id: orderId })}`, { method: "GET" }, "detalhe"),
    "detalhe",
  );
}

export function postComToken(lojaId: string, caminho: string, corpo: Record<string, unknown>): Promise<unknown> {
  return comToken(
    lojaId,
    (token) =>
      chamar(`${BASE}${caminho}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ auth_token: token, ...corpo }) }, caminho),
    caminho,
  );
}
