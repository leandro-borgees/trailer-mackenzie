import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { gerarUserCode, expiraEm } from "@/lib/ifood/auth";
import { ErroIfood } from "@/lib/ifood/config";

/** Passo 1 da conexão: gera o código de vínculo que o lojista digita no
 * Portal do Parceiro do iFood. */
export async function POST(request: Request) {
  const { lojaId } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;

  try {
    const codigo = await gerarUserCode();
    const supabase = createServiceRoleClient();
    const agora = new Date().toISOString();

    const { error: erroSecreta } = await supabase.from("loja_integracoes_secretas").upsert(
      {
        loja_id: lojaId,
        provedor: "ifood",
        user_code: codigo.userCode,
        authorization_code_verifier: codigo.authorizationCodeVerifier,
        user_code_expira_em: expiraEm(codigo.expiresIn),
        access_token: null,
        refresh_token: null,
        token_expira_em: null,
        merchants_pendentes: null,
      },
      { onConflict: "loja_id,provedor" },
    );
    if (erroSecreta) throw erroSecreta;

    const { error } = await supabase.from("loja_integracoes").upsert(
      {
        loja_id: lojaId,
        provedor: "ifood",
        status: "aguardando_autorizacao",
        merchant_id: null,
        merchant_nome: null,
        ultimo_erro: null,
        atualizado_em: agora,
      },
      { onConflict: "loja_id,provedor" },
    );
    if (error) throw error;

    return NextResponse.json({
      userCode: codigo.userCode,
      verificationUrl: codigo.verificationUrlComplete || codigo.verificationUrl,
      expiraEm: expiraEm(codigo.expiresIn),
    });
  } catch (e) {
    const status = e instanceof ErroIfood ? e.status : 500;
    const mensagem = e instanceof ErroIfood ? e.message : "Não foi possível iniciar a conexão.";
    if (!(e instanceof ErroIfood)) console.error("[ifood] iniciar", e);
    return NextResponse.json({ error: mensagem }, { status });
  }
}
