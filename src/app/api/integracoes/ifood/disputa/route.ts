import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { aceitarDisputa, recusarDisputa } from "@/lib/ifood/acoes";

/** A loja responde ao pedido de cancelamento do cliente (handshake do iFood):
 * avisa o iFood PRIMEIRO e, só se der certo, fecha a disputa aqui. */
export async function POST(request: Request) {
  const { disputaId, acao, motivo } = await request.json().catch(() => ({}));
  if (typeof disputaId !== "string" || (acao !== "aceitar" && acao !== "recusar")) {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  }
  const motivoLimpo = typeof motivo === "string" ? motivo.trim().slice(0, 255) : "";
  if (acao === "recusar" && !motivoLimpo) {
    return NextResponse.json({ error: "Informe o motivo da recusa." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  // lida com a sessão do usuário: a RLS só devolve disputa de loja que ele administra.
  const { data: disputa } = await supabase.from("ifood_disputas").select("id, loja_id, status").eq("id", disputaId).maybeSingle();
  if (!disputa) return NextResponse.json({ error: "Disputa não encontrada." }, { status: 404 });
  const { data: ehAdmin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: disputa.loja_id });
  if (!ehAdmin) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  if (disputa.status !== "pendente") return NextResponse.json({ error: "Essa negociação já foi encerrada." }, { status: 409 });

  try {
    if (acao === "aceitar") await aceitarDisputa(disputa.loja_id, disputa.id);
    else await recusarDisputa(disputa.loja_id, disputa.id, motivoLimpo);
  } catch (e) {
    console.error("[ifood] resposta à disputa falhou", e);
    return NextResponse.json({ error: "O iFood não aceitou a resposta. Ela pode ter expirado." }, { status: 502 });
  }

  const { error } = await createServiceRoleClient().rpc("ifood_fechar_disputa", {
    p_loja_id: disputa.loja_id,
    p_disputa_id: disputa.id,
    p_status: acao === "aceitar" ? "aceita" : "recusada",
    p_motivo_recusa: acao === "recusar" ? motivoLimpo : null,
  });
  if (error) console.error("[ifood] não fechou a disputa localmente", error);

  return NextResponse.json({ ok: true });
}
