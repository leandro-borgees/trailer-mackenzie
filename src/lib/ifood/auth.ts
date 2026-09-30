import { createServiceRoleClient } from "@/lib/supabase/service-role";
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
      "O iFood recusou a requisição de autenticação.",
      resposta.status === 400 || resposta.status === 401 ? 400 : 502,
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

/** Access token válido da loja (renova se faltar pouco). Se a renovação
 * falhar, marca a integração como "erro" pra tela pedir reconexão. */
export async function getAccessToken(lojaId: string): Promise<string> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("loja_integracoes_secretas")
    .select("access_token, refresh_token, token_expira_em")
    .eq("loja_id", lojaId)
    .eq("provedor", "ifood")
    .maybeSingle();
  if (error) throw error;
  if (!data?.access_token) throw new ErroIfood("Loja não conectada ao iFood.", 409);

  const expira = data.token_expira_em ? new Date(data.token_expira_em).getTime() : 0;
  if (expira - Date.now() > MARGEM_RENOVACAO_MS) return data.access_token;

  if (!data.refresh_token) throw new ErroIfood("Sessão do iFood expirada. Reconecte a loja.", 401);
  try {
    const novo = await renovarToken(data.refresh_token);
    await supabase
      .from("loja_integracoes_secretas")
      .update({
        access_token: novo.accessToken,
        refresh_token: novo.refreshToken ?? data.refresh_token,
        token_expira_em: expiraEm(novo.expiresIn),
      })
      .eq("loja_id", lojaId)
      .eq("provedor", "ifood");
    return novo.accessToken;
  } catch (e) {
    await supabase
      .from("loja_integracoes")
      .update({
        status: "erro",
        ultimo_erro: "Não foi possível renovar o acesso ao iFood. Reconecte a loja.",
        atualizado_em: new Date().toISOString(),
      })
      .eq("loja_id", lojaId)
      .eq("provedor", "ifood");
    throw e;
  }
}
