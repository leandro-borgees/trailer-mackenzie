import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { MENSAGEM_MODULO_INDISPONIVEL, moduloIfoodAtivo } from "@/lib/ifood/modulos";
import { ErroConexao, exigirConexaoDaLoja } from "@/lib/integracoes/conexoes";
import { normalizarNomeCurto } from "@/lib/integracoes/liberacao";

/** Configura UMA conta: "fechar no iFood quando a loja estiver fechada aqui" e o nome curto que aparece em Pedidos.
 * Ao desligar o primeiro, a pausa que o Trailler criou é removida pelo próximo ciclo do polling. */
export async function POST(request: Request) {
  const { lojaId, conexaoId, sincronizarAberto, nomeCurto } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;

  const campos: Record<string, unknown> = {};
  if (sincronizarAberto !== undefined) {
    if (typeof sincronizarAberto !== "boolean") return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
    if (sincronizarAberto && !moduloIfoodAtivo("merchant")) {
      return NextResponse.json({ error: MENSAGEM_MODULO_INDISPONIVEL }, { status: 403 });
    }
    campos.sincronizar_aberto = sincronizarAberto;
  }
  if (nomeCurto !== undefined) {
    const nome = normalizarNomeCurto(nomeCurto);
    if (!nome) return NextResponse.json({ error: "O nome da conta deve ter de 1 a 24 caracteres." }, { status: 400 });
    campos.nome_curto = nome;
  }
  if (Object.keys(campos).length === 0) return NextResponse.json({ error: "Nada para salvar." }, { status: 400 });

  try {
    const conta = await exigirConexaoDaLoja(String(conexaoId ?? ""), lojaId, "ifood");
    const supabase = createServiceRoleClient();
    if (campos.nome_curto) {
      // nome único entre as contas do mesmo canal na mesma loja, senão o selo não distingue as contas
      const { data: irmas } = await supabase.from("loja_integracoes").select("id, nome_curto").eq("loja_id", lojaId).eq("provedor", "ifood").neq("id", conta.id);
      if ((irmas ?? []).some((i) => (i.nome_curto as string | null)?.toLowerCase() === (campos.nome_curto as string).toLowerCase())) {
        return NextResponse.json({ error: "Já existe uma conta do iFood com esse nome nesta loja." }, { status: 409 });
      }
    }
    const { error } = await supabase.from("loja_integracoes").update({ ...campos, atualizado_em: new Date().toISOString() }).eq("id", conta.id);
    if (error) return NextResponse.json({ error: "Não foi possível salvar." }, { status: 500 });
    // o nome gravado nos pedidos antigos serve de histórico: acompanha a renomeação
    if (campos.nome_curto) await supabase.from("pedidos").update({ origem_nome: campos.nome_curto }).eq("integracao_id", conta.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ErroConexao) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[ifood] config", e);
    return NextResponse.json({ error: "Não foi possível salvar." }, { status: 500 });
  }
}
