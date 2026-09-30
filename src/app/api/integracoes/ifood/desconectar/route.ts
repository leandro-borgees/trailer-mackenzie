import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";

/** Esquece os tokens e volta a integração pro estado "desconectada". */
export async function POST(request: Request) {
  const { lojaId } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;

  const supabase = createServiceRoleClient();
  const { error: erroSecreta } = await supabase.from("loja_integracoes_secretas").delete().eq("loja_id", lojaId).eq("provedor", "ifood");
  if (erroSecreta) return NextResponse.json({ error: "Não foi possível desconectar." }, { status: 500 });

  const { error } = await supabase
    .from("loja_integracoes")
    .update({
      status: "desconectada",
      merchant_id: null,
      merchant_nome: null,
      ultimo_erro: null,
      atualizado_em: new Date().toISOString(),
    })
    .eq("loja_id", lojaId)
    .eq("provedor", "ifood");
  if (error) return NextResponse.json({ error: "Não foi possível desconectar." }, { status: 500 });

  return NextResponse.json({ ok: true });
}
