// SÓ SERVIDOR (usa service role). Conexão OAuth de cada loja com o Mercado Pago.
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { registrarFalha } from "@/lib/saude/registrar";
import { lerTokens, precisaRenovar, tabelaAusente, tokenVencido, REDIRECT_URI, type TokensMercadoPago } from "./mp-oauth";

const API = "https://api.mercadopago.com";

/** As três envs juntas ligam o recurso; sem elas o botão não aparece. */
export function appMercadoPago() {
  const clientId = process.env.MERCADOPAGO_CLIENT_ID;
  const clientSecret = process.env.MERCADOPAGO_CLIENT_SECRET;
  const webhookSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  return clientId && clientSecret && webhookSecret ? { clientId, clientSecret, webhookSecret } : null;
}

export interface ConexaoMercadoPago {
  loja_id: string;
  mp_user_id: string;
  conta_nome: string | null;
  access_token: string;
  refresh_token: string;
  public_key: string;
  expira_em: string;
  desconectada_em: string | null;
}

const CAMPOS = "loja_id, mp_user_id, conta_nome, access_token, refresh_token, public_key, expira_em, desconectada_em";

/** Conexão ativa da loja. Sem a tabela = não conectada; qualquer outro erro é lançado (senão a loja conectada
 * cairia no token colado, misturado com a public key de outra conta). */
export async function lerConexao(lojaId: string): Promise<ConexaoMercadoPago | null> {
  const { data, error } = await createServiceRoleClient()
    .from("mercadopago_conexoes")
    .select(CAMPOS)
    .eq("loja_id", lojaId)
    .is("desconectada_em", null)
    .maybeSingle();
  if (error) {
    if (tabelaAusente(error)) return null;
    throw error;
  }
  return data as ConexaoMercadoPago | null;
}

export async function conexaoDisponivel(): Promise<boolean> {
  if (!appMercadoPago()) return false;
  const { error } = await createServiceRoleClient().from("mercadopago_conexoes").select("loja_id").limit(1);
  return !error;
}

/** Conexões de uma conta do Mercado Pago (a mesma conta pode estar em mais de uma loja). Inclui as recém
 * desconectadas, pra um pagamento em andamento ainda ser confirmado. */
export async function conexoesDaConta(mpUserId: string): Promise<ConexaoMercadoPago[]> {
  const { data, error } = await createServiceRoleClient().from("mercadopago_conexoes").select(CAMPOS).eq("mp_user_id", mpUserId);
  if (error) {
    if (tabelaAusente(error)) return [];
    throw error;
  }
  return (data ?? []) as ConexaoMercadoPago[];
}

/** Todas as conexões ativas (webhook de pagamento, que não diz de qual loja é). ponytail: teto de 100 lojas. */
export async function conexoesAtivas(): Promise<ConexaoMercadoPago[]> {
  const { data, error } = await createServiceRoleClient().from("mercadopago_conexoes").select(CAMPOS).is("desconectada_em", null).limit(100);
  if (error) {
    if (tabelaAusente(error)) return [];
    throw error;
  }
  return (data ?? []) as ConexaoMercadoPago[];
}

/** Conexão de uma loja para o webhook: vale também a recém-desconectada. */
export async function conexaoParaWebhook(lojaId: string): Promise<ConexaoMercadoPago | null> {
  const { data, error } = await createServiceRoleClient().from("mercadopago_conexoes").select(CAMPOS).eq("loja_id", lojaId).maybeSingle();
  if (error) {
    if (tabelaAusente(error)) return null;
    throw error;
  }
  return data as ConexaoMercadoPago | null;
}

async function pedirToken(corpo: Record<string, string>): Promise<TokensMercadoPago> {
  const app = appMercadoPago();
  if (!app) throw new Error("Envs do Mercado Pago ausentes.");
  const r = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ client_id: app.clientId, client_secret: app.clientSecret, ...corpo }),
    signal: AbortSignal.timeout(10000),
  });
  const dados = await r.json().catch(() => null);
  // nunca logar `dados`: a resposta de sucesso tem os tokens
  if (!r.ok) throw new Error(`oauth/token ${r.status}: ${dados?.error ?? ""} ${dados?.message ?? ""}`.trim());
  const tokens = lerTokens(dados);
  if (!tokens) throw new Error("oauth/token sem refresh_token: confira se o app permite acesso offline.");
  return tokens;
}

export const trocarCodigo = (code: string, verifier: string) =>
  pedirToken({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: REDIRECT_URI });

export async function consultarMercadoPago(accessToken: string, caminho: string) {
  const r = await fetch(`${API}${caminho}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(8000),
  });
  return { status: r.status, dados: r.ok ? ((await r.json().catch(() => null)) as unknown) : null };
}

/** O refresh token vale uma vez: só renova quem pegou a trava no banco, e o par novo é gravado de uma vez. */
export async function renovarConexao(lojaId: string): Promise<boolean> {
  const supabase = createServiceRoleClient();
  const trava = crypto.randomUUID();
  const { data: refresh, error } = await supabase.rpc("mercadopago_reservar_renovacao", { p_loja_id: lojaId, p_trava: trava });
  if (error || !refresh) return false; // outra chamada está renovando (ou a loja desconectou)

  let tokens: TokensMercadoPago;
  try {
    tokens = await pedirToken({ grant_type: "refresh_token", refresh_token: refresh as string });
  } catch (e) {
    // num timeout não dá pra saber se o token foi gasto: a trava vence sozinha e a falha fica registrada
    await registrarFalha({ tipo: "cobranca", lojaId, mensagem: `Não renovei o acesso ao Mercado Pago: ${e instanceof Error ? e.message : e}` });
    return false;
  }

  let ultimoErro = "";
  for (let i = 0; i < 3; i++) {
    const r = await supabase.rpc("mercadopago_gravar_renovacao", {
      p_loja_id: lojaId,
      p_trava: trava,
      p_refresh_antigo: refresh,
      p_access: tokens.accessToken,
      p_refresh: tokens.refreshToken,
      p_expira_em: tokens.expiraEm,
    });
    if (!r.error) return r.data === true; // false = a loja reconectou no meio; o par novo dela prevalece
    ultimoErro = r.error.message;
    await new Promise((ok) => setTimeout(ok, 500 * (i + 1)));
  }
  await registrarFalha({ tipo: "cobranca", lojaId, mensagem: `Renovei o Mercado Pago mas não gravei: reconecte a conta. ${ultimoErro}` });
  return false;
}

/** Conexão com o token em dia quando possível. `accessToken` nulo = venceu e não deu pra renovar. */
export async function conexaoComToken(lojaId: string, folgaMs: number): Promise<{ conexao: ConexaoMercadoPago; accessToken: string | null } | null> {
  let conexao = await lerConexao(lojaId);
  if (!conexao) return null;
  if (precisaRenovar(conexao.expira_em, folgaMs) && appMercadoPago()) {
    await renovarConexao(lojaId);
    conexao = (await lerConexao(lojaId)) ?? conexao;
  }
  return { conexao, accessToken: tokenVencido(conexao.expira_em) ? null : conexao.access_token };
}
