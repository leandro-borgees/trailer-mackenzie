import { createServiceRoleClient } from "@/lib/supabase/service-role";
import type { ConexaoId } from "@/lib/integracoes/conexoes";
import { ErroIfood, getCredenciaisIfood, IFOOD_BASE_URL } from "./config";

// Fluxo de app DISTRIBUÍDO (código de vínculo): gera userCode -> lojista
// autoriza no Portal do Parceiro -> troca o código de autorização por token.

export interface RespostaUserCode {
  userCode: string;
  authorizationCodeVerifier: string;
  verificationUrl: string;
  verificationUrlComplete: string;
  expiresIn: number;
}

interface RespostaToken {
  accessToken: string;
  refreshToken?: string;
  expiresIn: number;
}

async function postForm<T>(caminho: string, corpo: Record<string, string>): Promise<T> {
  const resposta = await fetch(`${IFOOD_BASE_URL}${caminho}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(corpo),
    cache: "no-store",
  });
  const texto = await resposta.text();
  if (!resposta.ok) {
    console.error("[ifood] falha em", caminho, resposta.status, texto);
    throw new ErroIfood(
      `O iFood recusou a requisição de autenticação (HTTP ${resposta.status}).`,
      [400, 401, 403].includes(resposta.status) ? 400 : 502,
    );
  }
  return JSON.parse(texto) as T;
}

export function gerarUserCode(): Promise<RespostaUserCode> {
  const { clientId } = getCredenciaisIfood();
  return postForm<RespostaUserCode>("/authentication/v1.0/oauth/userCode", { clientId });
}

export function trocarAuthorizationCode(authorizationCode: string, authorizationCodeVerifier: string): Promise<RespostaToken> {
  const { clientId, clientSecret } = getCredenciaisIfood();
  return postForm<RespostaToken>("/authentication/v1.0/oauth/token", {
    grantType: "authorization_code",
    clientId,
    clientSecret,
    authorizationCode,
    authorizationCodeVerifier,
  });
}

function renovarToken(refreshToken: string): Promise<RespostaToken> {
  const { clientId, clientSecret } = getCredenciaisIfood();
  return postForm<RespostaToken>("/authentication/v1.0/oauth/token", {
    grantType: "refresh_token",
    clientId,
    clientSecret,
    refreshToken,
  });
}

export function expiraEm(segundos: number): string {
  return new Date(Date.now() + segundos * 1000).toISOString();
}

const MARGEM_RENOVACAO_MS = 10 * 60 * 1000;

interface LinhaAutorizacao {
  access_token: string | null;
  refresh_token: string | null;
  token_expira_em: string | null;
}

async function lerAutorizacao(autorizacaoId: string): Promise<LinhaAutorizacao | null> {
  const { data, error } = await createServiceRoleClient()
    .from("integracao_autorizacoes")
    .select("access_token, refresh_token, token_expira_em")
    .eq("id", autorizacaoId)
    .maybeSingle();
  if (error) throw error;
  return (data as LinhaAutorizacao | null) ?? null;
}

const tokenValido = (a: LinhaAutorizacao | null): a is LinhaAutorizacao & { access_token: string } =>
  !!a?.access_token && (a.token_expira_em ? new Date(a.token_expira_em).getTime() : 0) - Date.now() > MARGEM_RENOVACAO_MS;

/** Access token válido da AUTORIZAÇÃO (o login que enxerga uma ou várias lojas do iFood). Várias contas da mesma
 * loja podem dividir a mesma autorização, e o polling renova em paralelo: a renovação só grava se o refresh token
 * ainda é o que lemos (troca condicional). Quem perde a corrida lê o token que o outro já gravou, assim um
 * refresh token que o iFood gira não é usado duas vezes. */
export async function getAccessTokenDaAutorizacao(autorizacaoId: string): Promise<string> {
  const supabase = createServiceRoleClient();
  const atual = await lerAutorizacao(autorizacaoId);
  if (!atual?.access_token) throw new ErroIfood("Loja não conectada ao iFood.", 409);
  if (tokenValido(atual)) return atual.access_token;
  if (!atual.refresh_token) throw new ErroIfood("Sessão do iFood expirada. Reconecte a loja.", 401);

  try {
    const novo = await renovarToken(atual.refresh_token);
    const { data: gravado, error } = await supabase
      .from("integracao_autorizacoes")
      .update({
        access_token: novo.accessToken,
        refresh_token: novo.refreshToken ?? atual.refresh_token,
        token_expira_em: expiraEm(novo.expiresIn),
        atualizado_em: new Date().toISOString(),
      })
      .eq("id", autorizacaoId)
      .eq("refresh_token", atual.refresh_token)
      .select("id");
    if (error) throw error;
    if (gravado && gravado.length > 0) return novo.accessToken;
    // outro ciclo renovou primeiro: usa o que ele gravou
    const depois = await lerAutorizacao(autorizacaoId);
    if (tokenValido(depois)) return depois.access_token;
    return novo.accessToken;
  } catch (e) {
    // a renovação pode ter falhado porque o outro ciclo já girou o refresh token: confere antes de dar erro
    const depois = await lerAutorizacao(autorizacaoId).catch(() => null);
    if (tokenValido(depois)) return depois.access_token;
    // iFood fora do ar ou limitando (5xx/429): a conta continua ligada e o próximo ciclo tenta de novo
    if (!(e instanceof ErroIfood) || e.status !== 400) throw e;
    // erro só nas contas DESTA autorização; as de outras autorizações seguem funcionando
    await supabase
      .from("loja_integracoes")
      .update({
        status: "erro",
        ultimo_erro: "Não foi possível renovar o acesso ao iFood. Reconecte a loja.",
        atualizado_em: new Date().toISOString(),
      })
      .eq("autorizacao_id", autorizacaoId);
    throw e;
  }
}

/** Access token da conta (conexão) informada. */
export async function getAccessToken(conexao: ConexaoId): Promise<string> {
  const { data, error } = await createServiceRoleClient()
    .from("loja_integracoes")
    .select("autorizacao_id, provedor")
    .eq("id", conexao)
    .maybeSingle();
  if (error) throw error;
  if (!data || data.provedor !== "ifood" || !data.autorizacao_id) throw new ErroIfood("Loja não conectada ao iFood.", 409);
  return getAccessTokenDaAutorizacao(data.autorizacao_id as string);
}
