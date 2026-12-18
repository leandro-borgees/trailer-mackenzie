import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { ErroConexao, exigirConexaoDaLoja } from "@/lib/integracoes/conexoes";
import { multiplasContasLiberadas } from "@/lib/integracoes/liberacao";
import { apagarAutorizacaoSemUso } from "@/lib/ifood/conectar";

/** Desconecta UMA conta. A conta fica no banco (pedidos antigos continuam apontando pra ela); o login só é
 * esquecido se nenhuma outra conta o usa, então desligar uma conta nunca derruba as que dividem o mesmo login. */
export async function POST(request: Request) {
  const { lojaId, conexaoId } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;

  try {
    const conta = await exigirConexaoDaLoja(String(conexaoId ?? ""), lojaId, "ifood");
    const supabase = createServiceRoleClient();
    // Antes da migration B o índice do merchant vale pra conta desconectada também: então libera o merchant
    // como antes. Com a B, o merchant fica guardado pra identificar o histórico.
    const guardarMerchant = await multiplasContasLiberadas();

    // pausa que nós criamos no iFood: a próxima reconciliação não roda mais (conta desligada), então tenta tirar agora
    const { error } = await supabase
      .from("loja_integracoes")
      .update({
        status: "desconectada",
        ...(guardarMerchant ? {} : { merchant_id: null, merchant_nome: null }),
        autorizacao_id: null,
        sincronizar_aberto: false,
        ultimo_erro: null,
        atualizado_em: new Date().toISOString(),
      })
      .eq("id", conta.id);
    if (error) return NextResponse.json({ error: "Não foi possível desconectar." }, { status: 500 });

    if (conta.autorizacao_id) await apagarAutorizacaoSemUso(conta.autorizacao_id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ErroConexao) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[ifood] desconectar", e);
    return NextResponse.json({ error: "Não foi possível desconectar." }, { status: 500 });
  }
}
