import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { MENSAGEM_MODULO_INDISPONIVEL, moduloIfoodAtivo } from "@/lib/ifood/modulos";

/** Liga/desliga "fechar no iFood quando a loja estiver fechada aqui". Ao desligar,
 * a pausa que o Trailler criou é removida pelo próximo ciclo do polling. */
export async function POST(request: Request) {
  const { lojaId, sincronizarAberto } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;
  if (typeof sincronizarAberto !== "boolean") return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  if (sincronizarAberto && !moduloIfoodAtivo("merchant")) {
    return NextResponse.json({ error: MENSAGEM_MODULO_INDISPONIVEL }, { status: 403 });
  }

  const { error } = await createServiceRoleClient()
    .from("loja_integracoes")
    .update({ sincronizar_aberto: sincronizarAberto, atualizado_em: new Date().toISOString() })
    .eq("loja_id", lojaId)
    .eq("provedor", "ifood");
  if (error) return NextResponse.json({ error: "Não foi possível salvar." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
