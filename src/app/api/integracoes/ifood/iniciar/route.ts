import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { gerarUserCode, expiraEm } from "@/lib/ifood/auth";
import { ErroIfood } from "@/lib/ifood/config";
import { exigirConexaoDaLoja, ErroConexao } from "@/lib/integracoes/conexoes";
import { multiplasContasLiberadas, MENSAGEM_SEGUNDA_CONTA_INDISPONIVEL } from "@/lib/integracoes/liberacao";

/** Passo 1 da conexão: gera o código de vínculo que o lojista digita no Portal do Parceiro do iFood.
 * Cada fluxo é uma SESSÃO própria (várias podem andar ao mesmo tempo); `conexaoId` reautoriza uma conta
 * existente, sem ele é uma conta nova ("Adicionar outra loja"). */
export async function POST(request: Request) {
  const { lojaId, conexaoId } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;

  try {
    const supabase = createServiceRoleClient();
    if (conexaoId) {
      await exigirConexaoDaLoja(String(conexaoId), lojaId, "ifood");
    } else if (!(await multiplasContasLiberadas())) {
      const { count } = await supabase
        .from("loja_integracoes")
        .select("id", { count: "exact", head: true })
        .eq("loja_id", lojaId)
        .eq("provedor", "ifood")
        .not("merchant_id", "is", null);
      if ((count ?? 0) > 0) return NextResponse.json({ error: MENSAGEM_SEGUNDA_CONTA_INDISPONIVEL }, { status: 409 });
    }

    const codigo = await gerarUserCode();
    // sessões velhas (expiradas há mais de 1 dia) saem junto, pra tabela não crescer
    await supabase.from("integracao_sessoes").delete().eq("loja_id", lojaId).lt("criado_em", new Date(Date.now() - 86_400_000).toISOString());

    const { data, error } = await supabase
      .from("integracao_sessoes")
      .insert({
        loja_id: lojaId,
        provedor: "ifood",
        conexao_id: conexaoId ?? null,
        user_code: codigo.userCode,
        authorization_code_verifier: codigo.authorizationCodeVerifier,
        expira_em: expiraEm(codigo.expiresIn),
      })
      .select("id")
      .single();
    if (error) throw error;

    return NextResponse.json({
      sessaoId: data.id,
      userCode: codigo.userCode,
      verificationUrl: codigo.verificationUrlComplete || codigo.verificationUrl,
      expiraEm: expiraEm(codigo.expiresIn),
    });
  } catch (e) {
    if (e instanceof ErroConexao) return NextResponse.json({ error: e.message }, { status: e.status });
    const status = e instanceof ErroIfood ? e.status : 500;
    const mensagem = e instanceof ErroIfood ? e.message : "Não foi possível iniciar a conexão.";
    if (!(e instanceof ErroIfood)) console.error("[ifood] iniciar", e);
    return NextResponse.json({ error: mensagem }, { status });
  }
}
