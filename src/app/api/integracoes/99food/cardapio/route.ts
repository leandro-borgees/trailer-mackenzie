import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { Erro99, postComToken } from "@/lib/99food/client";
import { conexoesDaLoja, ErroConexao, exigirConexaoDaLoja } from "@/lib/integracoes/conexoes";

/** Envia o cardápio publicado da loja pra 99Food. SUBSTITUI o cardápio inteiro lá, por isso só
 * funciona na loja de teste (serve pra homologação). O id de cada item é o id do produto aqui. */
export async function POST(request: Request) {
  const { lojaId, conexaoId } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;

  const supabase = createServiceRoleClient();
  const { data: loja } = await supabase.from("lojas").select("slug").eq("id", lojaId).maybeSingle();
  if (loja?.slug !== "loja-teste") return NextResponse.json({ error: "O envio de cardápio só está liberado na loja de teste." }, { status: 403 });

  const { data: produtos, error } = await supabase
    .from("produtos")
    .select("id, nome, descricao, preco, categoria, disponivel_hoje")
    .eq("loja_id", lojaId)
    .eq("ativo", true);
  if (error) return NextResponse.json({ error: "Não foi possível ler o cardápio." }, { status: 500 });
  if (!produtos || produtos.length < 5) {
    return NextResponse.json({ error: `A 99Food pede pelo menos 5 produtos ativos. Esta loja tem ${produtos?.length ?? 0}.` }, { status: 400 });
  }

  const categorias = new Map<string, string[]>();
  for (const p of produtos) {
    const nome = (p.categoria as string | null)?.trim() || "Cardápio";
    categorias.set(nome, [...(categorias.get(nome) ?? []), p.id as string]);
  }
  const cats = [...categorias].map(([nome, ids], i) => ({ app_category_id: `cat-${i + 1}`, category_name: nome, priority: i + 1, app_item_ids: ids }));

  // o cardápio vai pra UMA conta (substitui o cardápio dela): a escolhida, ou a única da loja
  let conta;
  try {
    if (conexaoId) conta = await exigirConexaoDaLoja(String(conexaoId), lojaId, "99food");
    else {
      const contas = await conexoesDaLoja(lojaId, "99food");
      if (contas.length !== 1) return NextResponse.json({ error: "Escolha a conta da 99Food." }, { status: 400 });
      conta = contas[0];
    }
  } catch (e) {
    if (e instanceof ErroConexao) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }

  try {
    await postComToken(conta.id, "/v3/item/item/upload", {
      menus: [{ app_menu_id: "menu-1", menu_name: "Cardápio", app_category_ids: cats.map((c) => c.app_category_id) }],
      categories: cats,
      items: produtos.map((p) => ({
        app_item_id: p.id,
        item_name: p.nome,
        short_desc: p.descricao || undefined,
        price: Math.round(Number(p.preco) * 100),
        status: p.disponivel_hoje === false ? 2 : 1,
        is_sold_separately: true,
      })),
      modifier_groups: [],
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Erro99 ? e.message : "Não foi possível enviar o cardápio." }, { status: 502 });
  }
  return NextResponse.json({ ok: true, itens: produtos.length });
}
