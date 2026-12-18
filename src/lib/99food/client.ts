import { createServiceRoleClient } from "@/lib/supabase/service-role";
import type { ConexaoId } from "@/lib/integracoes/conexoes";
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

/** Os dados que identificam UMA loja da 99Food: o `app_shop_id` (o vínculo com o app, no contrato com a 99) e o
 * login (autorização) onde o token dela é guardado. Conexão antiga: app_shop_id = id da loja no Trailler. */
interface Conta99 {
  id: ConexaoId;
  loja_id: string;
  app_shop_id: string;
  autorizacao_id: string | null;
}

async function carregarConta(conexao: ConexaoId): Promise<Conta99> {
  const { data, error } = await createServiceRoleClient()
    .from("loja_integracoes")
    .select("id, loja_id, provedor, app_shop_id, autorizacao_id")
    .eq("id", conexao)
    .maybeSingle();
  if (error) throw new Erro99("Não foi possível ler a conta da 99Food.");
  if (!data || data.provedor !== "99food" || !data.app_shop_id) throw new Erro99("Conta da 99Food não encontrada.");
  return data as unknown as Conta99;
}

async function buscarToken(conta: Conta99): Promise<string> {
  // renova antes de ler: loja recém-vinculada ainda não tem token, e `get` e `refresh`
  // aceitam só 1 chamada a cada 30 s cada um. Se o token atual ainda vale, o refresh falha e tudo bem.
  await chamar(urlToken("refresh", conta.app_shop_id), { method: "GET" }, "renovar token").catch(() => null);
  const r = await chamar(urlToken("get", conta.app_shop_id), { method: "GET" }, "token");
  if (r.errno === 10005) throw new Erro99("A 99Food pediu para esperar. Tente de novo em 30 segundos.", r.errno);
  const dados = (r.data ?? {}) as { auth_token?: string; token_expiration_time?: number };
  if (r.errno !== 0 || !dados.auth_token) {
    throw new Erro99(`99Food não liberou o acesso a esta loja (código ${r.errno ?? "?"}). Confira se a loja está vinculada ao app.`, r.errno);
  }
  const supabase = createServiceRoleClient();
  const gravar = {
    access_token: dados.auth_token,
    token_expira_em: dados.token_expiration_time ? new Date(dados.token_expiration_time * 1000).toISOString() : null,
    atualizado_em: new Date().toISOString(),
  };
  // o token é DESTA conta (cada loja da 99Food tem o seu): guardado na autorização ligada a ela
  if (conta.autorizacao_id) {
    const { error } = await supabase.from("integracao_autorizacoes").update(gravar).eq("id", conta.autorizacao_id);
    if (error) console.error("[99food] não gravou o token", error.message);
  } else {
    const { data: nova, error } = await supabase
      .from("integracao_autorizacoes")
      .insert({ loja_id: conta.loja_id, provedor: "99food", ...gravar })
      .select("id")
      .single();
    if (error || !nova) console.error("[99food] não gravou o token", error?.message);
    else await supabase.from("loja_integracoes").update({ autorizacao_id: nova.id }).eq("id", conta.id);
  }
  return dados.auth_token;
}

/** Token da conta: o guardado enquanto vale; senão pega (e renova) na 99Food. */
export async function tokenDaConta(conexao: ConexaoId, forcar = false): Promise<string> {
  const conta = await carregarConta(conexao);
  if (!forcar && conta.autorizacao_id) {
    const { data } = await createServiceRoleClient()
      .from("integracao_autorizacoes")
      .select("access_token, token_expira_em")
      .eq("id", conta.autorizacao_id)
      .maybeSingle();
    if (data?.access_token && (!data.token_expira_em || new Date(data.token_expira_em).getTime() > Date.now() + 60_000)) {
      return data.access_token as string;
    }
  }
  return buscarToken(conta);
}

async function comToken(conexao: ConexaoId, fazer: (token: string) => Promise<Resposta>, rotulo: string): Promise<unknown> {
  let r = await fazer(await tokenDaConta(conexao));
  if (r.errno !== undefined && TOKEN_INVALIDO.has(r.errno)) r = await fazer(await tokenDaConta(conexao, true));
  if (r.errno !== 0) throw new Erro99(`99Food recusou (${rotulo}): ${r.errmsg || "erro"} [${r.errno ?? "?"}]`, r.errno);
  return r.data;
}

/** POST de ação sobre um pedido. O `order_id` vai como número puro no JSON (é `long` na API),
 * por isso o corpo é montado à mão. */
export function acaoNoPedido(
  conexao: ConexaoId,
  caminho: string,
  orderId: string,
  extra: Record<string, string | number> = {},
): Promise<unknown> {
  if (!/^\d+$/.test(orderId)) throw new Erro99("Id de pedido inválido.");
  return comToken(
    conexao,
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

export function detalheDoPedido(conexao: ConexaoId, orderId: string): Promise<unknown> {
  return comToken(
    conexao,
    (token) => chamar(`${BASE}/v1/order/order/detail?${new URLSearchParams({ auth_token: token, order_id: orderId })}`, { method: "GET" }, "detalhe"),
    "detalhe",
  );
}

export function postComToken(conexao: ConexaoId, caminho: string, corpo: Record<string, unknown>): Promise<unknown> {
  return comToken(
    conexao,
    (token) =>
      chamar(`${BASE}${caminho}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ auth_token: token, ...corpo }) }, caminho),
    caminho,
  );
}
