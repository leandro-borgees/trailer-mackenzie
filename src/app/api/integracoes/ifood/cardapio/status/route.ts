import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { ifoodPatch } from "@/lib/ifood/client";
import { moduloIfoodAtivo } from "@/lib/ifood/modulos";

/** "Disponível hoje" de um produto importado do iFood: pausa/reativa o item no
 * iFood. O painel chama isto ANTES de gravar aqui; se o iFood recusar, nada
 * muda. Produto sem vínculo com o iFood, ou loja sem iFood conectado, não
 * precisa de nada (sincronizado: false) e a mudança local segue normal. */
export async function POST(request: Request) {
  const { produtoId, disponivel } = await request.json().catch(() => ({}));
  // sem o módulo Catálogo liberado não dá pra pausar no iFood: a mudança segue só aqui (nunca trava o lojista)
  if (!moduloIfoodAtivo("catalog")) return NextResponse.json({ sincronizado: false });
  if (typeof produtoId !== "string" || typeof disponivel !== "boolean") {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  // lido com a sessão do usuário: a RLS só devolve produto de loja que ele administra.
  const { data: produto } = await supabase.from("produtos").select("id, loja_id, ifood_item_id").eq("id", produtoId).maybeSingle();
  if (!produto) return NextResponse.json({ error: "Produto não encontrado." }, { status: 404 });
  const { data: ehAdmin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: produto.loja_id });
  if (!ehAdmin) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  if (!produto.ifood_item_id) return NextResponse.json({ sincronizado: false });

  const { data: integracao } = await createServiceRoleClient()
    .from("loja_integracoes")
    .select("merchant_id, status")
    .eq("loja_id", produto.loja_id)
    .eq("provedor", "ifood")
    .maybeSingle();
  if (integracao?.status !== "conectada" || !integracao.merchant_id) return NextResponse.json({ sincronizado: false });

  try {
    await ifoodPatch(produto.loja_id, `/catalog/v2.0/merchants/${integracao.merchant_id}/items/status`, {
      itemId: produto.ifood_item_id,
      status: disponivel ? "AVAILABLE" : "UNAVAILABLE",
    });
  } catch (e) {
    console.error("[ifood] não pausou/reativou o item", e);
    return NextResponse.json({ error: "O iFood não aceitou a mudança. O item continua como estava." }, { status: 502 });
  }
  return NextResponse.json({ sincronizado: true });
}
