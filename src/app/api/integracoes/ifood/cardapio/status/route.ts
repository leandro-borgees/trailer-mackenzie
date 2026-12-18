import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sincronizarDisponibilidadePorConta } from "@/lib/ifood/pausar-item";
import { registrarPausaManual } from "@/lib/integracoes/pausas";
import { moduloIfoodAtivo } from "@/lib/ifood/modulos";

/** "Disponível hoje" de um produto vinculado ao iFood: pausa/reativa o item em cada conta vinculada e devolve o
 * resultado por conta (confirmado, falhou, ação manual). Produto sem vínculo com o iFood, ou loja sem iFood conectado, não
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
  try {
    // resultado por conta; a mudança local segue sempre (uma conta com falha não desfaz nem bloqueia as outras)
    const contas = await sincronizarDisponibilidadePorConta(produto.loja_id, produto.id, disponivel);
    await registrarPausaManual(produto.loja_id, produto.id, disponivel, contas, user.id);
    return NextResponse.json({ sincronizado: contas.some((c) => c.estado === "confirmado"), contas });
  } catch (e) {
    console.error("[ifood] não pausou/reativou o item", e);
    return NextResponse.json({ error: "Não foi possível sincronizar com o iFood agora." }, { status: 502 });
  }
}
