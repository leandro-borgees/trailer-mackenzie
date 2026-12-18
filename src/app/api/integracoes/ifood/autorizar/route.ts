import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { expiraEm, trocarAuthorizationCode } from "@/lib/ifood/auth";
import { listarMerchants } from "@/lib/ifood/client";
import { ErroIfood } from "@/lib/ifood/config";
import { conectarMerchants, encerrarSessao, lerSessao } from "@/lib/ifood/conectar";
import { MENSAGEM_MERCHANT_DUPLICADO } from "@/lib/ifood/merchant-duplicado";

/** Passo 2: o lojista cola o código de autorização do Portal do Parceiro. Trocamos por token (uma
 * AUTORIZAÇÃO, o login), e vinculamos a loja do iFood, ou pedimos pra escolher quais, se o login enxergar várias. */
export async function POST(request: Request) {
  const { lojaId, sessaoId, authorizationCode } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;
  if (typeof authorizationCode !== "string" || !authorizationCode.trim()) {
    return NextResponse.json({ error: "Informe o código de autorização." }, { status: 400 });
  }

  try {
    const supabase = createServiceRoleClient();
    const sessao = await lerSessao(sessaoId, lojaId);
    if (!sessao?.authorization_code_verifier) {
      return NextResponse.json({ error: "Nenhuma conexão em andamento. Comece de novo." }, { status: 409 });
    }
    if (sessao.expira_em && new Date(sessao.expira_em).getTime() < Date.now()) {
      return NextResponse.json({ error: "O código expirou. Gere um novo." }, { status: 410 });
    }

    const token = await trocarAuthorizationCode(authorizationCode.trim(), sessao.authorization_code_verifier);
    const { data: aut, error: erroToken } = await supabase
      .from("integracao_autorizacoes")
      .insert({
        loja_id: lojaId,
        provedor: "ifood",
        access_token: token.accessToken,
        refresh_token: token.refreshToken ?? null,
        token_expira_em: expiraEm(token.expiresIn),
      })
      .select("id")
      .single();
    if (erroToken) throw erroToken;
    await supabase
      .from("integracao_sessoes")
      .update({ autorizacao_id: aut.id, user_code: null, authorization_code_verifier: null })
      .eq("id", sessao.id);
    const comAutorizacao = { ...sessao, autorizacao_id: aut.id as string, authorization_code_verifier: null };

    let merchants;
    try {
      merchants = await listarMerchants(aut.id as string);
    } catch (e) {
      // App sem o módulo Merchant (homologação só de Orders + Events): o iFood nega a listagem.
      // O token já está salvo; o lojista informa o ID da loja à mão (rota `vincular`, modo manual).
      if (e instanceof ErroIfood && (e.statusOrigem === 401 || e.statusOrigem === 403 || e.statusOrigem === 404)) {
        return NextResponse.json({ informarMerchant: true, sessaoId: sessao.id });
      }
      throw e;
    }
    if (merchants.length === 0) {
      await encerrarSessao(comAutorizacao);
      return NextResponse.json({ error: "Nenhuma loja do iFood foi liberada para este app." }, { status: 422 });
    }

    // Várias lojas no mesmo login (e fluxo de conta nova): o lojista escolhe quais ligar. Mostra as já ligadas.
    if (merchants.length > 1 && !sessao.conexao_id) {
      await supabase.from("integracao_sessoes").update({ merchants_pendentes: merchants.map((m) => ({ id: m.id, name: m.name })) }).eq("id", sessao.id);
      const { data: contas } = await supabase.from("loja_integracoes").select("id, merchant_id, nome_curto, status").eq("loja_id", lojaId).eq("provedor", "ifood");
      const porMerchant = new Map((contas ?? []).filter((c) => c.merchant_id && c.status === "conectada").map((c) => [c.merchant_id as string, c]));
      return NextResponse.json({
        sessaoId: sessao.id,
        escolher: merchants.map((m) => ({
          id: m.id,
          nome: m.name,
          jaConectada: porMerchant.has(m.id),
          nomeConta: (porMerchant.get(m.id)?.nome_curto as string | null) ?? null,
        })),
      });
    }

    const r = await conectarMerchants(comAutorizacao, merchants.length > 1 ? merchants : [merchants[0]]);
    await encerrarSessao(comAutorizacao);
    if (r.bloqueio) return NextResponse.json({ error: r.bloqueio }, { status: 409 });
    if (r.conectadas.length === 0 && r.duplicadas.length > 0) return NextResponse.json({ error: MENSAGEM_MERCHANT_DUPLICADO }, { status: 409 });
    return NextResponse.json({ conectada: true, contas: r.conectadas.length });
  } catch (e) {
    const status = e instanceof ErroIfood ? e.status : 500;
    const mensagem = e instanceof ErroIfood ? e.message : "Não foi possível concluir a conexão.";
    if (!(e instanceof ErroIfood)) console.error("[ifood] autorizar", e);
    return NextResponse.json({ error: mensagem }, { status });
  }
}
