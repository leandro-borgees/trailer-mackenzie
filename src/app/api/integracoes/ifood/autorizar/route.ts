import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { expiraEm, trocarAuthorizationCode } from "@/lib/ifood/auth";
import { listarMerchants } from "@/lib/ifood/client";
import { ErroIfood } from "@/lib/ifood/config";
import { abortarConexao, ehMerchantDuplicado, MENSAGEM_MERCHANT_DUPLICADO } from "@/lib/ifood/merchant-duplicado";

/** Passo 2: o lojista cola o código de autorização do Portal do Parceiro.
 * Trocamos por token e vinculamos a loja (ou pedimos pra escolher, se o
 * token enxergar mais de uma loja do iFood). */
export async function POST(request: Request) {
  const { lojaId, authorizationCode } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;
  if (typeof authorizationCode !== "string" || !authorizationCode.trim()) {
    return NextResponse.json({ error: "Informe o código de autorização." }, { status: 400 });
  }

  try {
    const supabase = createServiceRoleClient();
    const { data: secreta, error: erroLeitura } = await supabase
      .from("loja_integracoes_secretas")
      .select("authorization_code_verifier, user_code_expira_em")
      .eq("loja_id", lojaId)
      .eq("provedor", "ifood")
      .maybeSingle();
    if (erroLeitura) throw erroLeitura;
    if (!secreta?.authorization_code_verifier) {
      return NextResponse.json({ error: "Nenhuma conexão em andamento. Comece de novo." }, { status: 409 });
    }
    if (secreta.user_code_expira_em && new Date(secreta.user_code_expira_em).getTime() < Date.now()) {
      return NextResponse.json({ error: "O código expirou. Gere um novo." }, { status: 410 });
    }

    const token = await trocarAuthorizationCode(authorizationCode.trim(), secreta.authorization_code_verifier);
    const { error: erroToken } = await supabase
      .from("loja_integracoes_secretas")
      .update({
        access_token: token.accessToken,
        refresh_token: token.refreshToken ?? null,
        token_expira_em: expiraEm(token.expiresIn),
        user_code: null,
        authorization_code_verifier: null,
        user_code_expira_em: null,
      })
      .eq("loja_id", lojaId)
      .eq("provedor", "ifood");
    if (erroToken) throw erroToken;

    let merchants;
    try {
      merchants = await listarMerchants(lojaId);
    } catch (e) {
      // App sem o módulo Merchant (homologação só de Orders + Events): o iFood nega a listagem.
      // O token já está salvo; o lojista informa o ID da loja à mão (rota `vincular`, modo manual).
      if (e instanceof ErroIfood && (e.statusOrigem === 401 || e.statusOrigem === 403 || e.statusOrigem === 404)) {
        return NextResponse.json({ informarMerchant: true });
      }
      throw e;
    }
    if (merchants.length === 0) {
      return NextResponse.json({ error: "Nenhuma loja do iFood foi liberada para este app." }, { status: 422 });
    }

    if (merchants.length > 1) {
      await supabase
        .from("loja_integracoes_secretas")
        .update({ merchants_pendentes: merchants.map((m) => ({ id: m.id, name: m.name })) })
        .eq("loja_id", lojaId)
        .eq("provedor", "ifood");
      return NextResponse.json({ escolher: merchants.map((m) => ({ id: m.id, nome: m.name })) });
    }

    const [unica] = merchants;
    const { error } = await supabase
      .from("loja_integracoes")
      .update({
        status: "conectada",
        merchant_id: unica.id,
        merchant_nome: unica.name,
        ultimo_erro: null,
        atualizado_em: new Date().toISOString(),
      })
      .eq("loja_id", lojaId)
      .eq("provedor", "ifood");
    if (ehMerchantDuplicado(error)) {
      await abortarConexao(lojaId);
      return NextResponse.json({ error: MENSAGEM_MERCHANT_DUPLICADO }, { status: 409 });
    }
    if (error) throw error;

    return NextResponse.json({ conectada: true });
  } catch (e) {
    const status = e instanceof ErroIfood ? e.status : 500;
    const mensagem = e instanceof ErroIfood ? e.message : "Não foi possível concluir a conexão.";
    if (!(e instanceof ErroIfood)) console.error("[ifood] autorizar", e);
    return NextResponse.json({ error: mensagem }, { status });
  }
}
