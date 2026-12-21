import { NextResponse } from "next/server";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { moduloIfoodAtivo } from "@/lib/ifood/modulos";
import { sincronizarPrecoPorConta } from "@/lib/ifood/preco-item";
import { createClient } from "@/lib/supabase/server";

/** Depois de salvar o preço no Cardápio: leva o preço BASE (lido do banco, nunca do cliente) ao iFood em cada conta vinculada.
 * Produto sem vínculo, ou loja sem iFood, não precisa de nada. A mudança local segue sempre. */
export async function POST(request: Request) {
  if (!moduloIfoodAtivo("catalog")) return NextResponse.json({ sincronizado: false });
  const { produtoId } = await request.json().catch(() => ({}));
  if (typeof produtoId !== "string" || !produtoId) return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  // a loja vem do produto lido com a sessão do usuário (a RLS só devolve produto de loja que ele administra)
  const { data: produto } = await (await createClient()).from("produtos").select("loja_id").eq("id", produtoId).maybeSingle();
  if (!produto) return NextResponse.json({ error: "Produto não encontrado." }, { status: 404 });
  const negado = await exigirAdminDaLoja(produto.loja_id);
  if (negado) return negado;
  try {
    const contas = await sincronizarPrecoPorConta(produto.loja_id, produtoId);
    return NextResponse.json({ sincronizado: contas.some((c) => c.estado === "confirmado"), contas });
  } catch (e) {
    console.error("[ifood] não sincronizou o preço", e);
    return NextResponse.json({ error: "Não foi possível sincronizar o preço com o iFood agora." }, { status: 502 });
  }
}
