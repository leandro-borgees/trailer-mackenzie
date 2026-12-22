import { NextResponse } from "next/server";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { moduloIfoodAtivo } from "@/lib/ifood/modulos";
import { sincronizarComplementos } from "@/lib/ifood/complementos-item";
import { createClient } from "@/lib/supabase/server";

const lista = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 200) : []);

/** Depois de salvar complementos no Cardápio: leva preço e status (lidos do banco) ao iFood. */
export async function POST(request: Request) {
  if (!moduloIfoodAtivo("catalog")) return NextResponse.json({ falhas: [] });
  const { produtoId, precos, status } = await request.json().catch(() => ({}));
  if (typeof produtoId !== "string" || !produtoId) return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  const { data: produto } = await (await createClient()).from("produtos").select("loja_id").eq("id", produtoId).maybeSingle();
  if (!produto) return NextResponse.json({ error: "Produto não encontrado." }, { status: 404 });
  const negado = await exigirAdminDaLoja(produto.loja_id);
  if (negado) return negado;
  try {
    return NextResponse.json({ falhas: await sincronizarComplementos(produto.loja_id, produtoId, lista(precos), lista(status)) });
  } catch (e) {
    console.error("[ifood] não sincronizou os complementos", e);
    return NextResponse.json({ error: "Não foi possível sincronizar os complementos com o iFood agora." }, { status: 502 });
  }
}
