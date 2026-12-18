import type { SupabaseClient } from "@supabase/supabase-js";

/** Produto local de um item de fora, pela mesma regra de `_item_externo_produto` no banco: vínculo da conta do pedido
 * (sugestão não vale); o `ifood_item_id` antigo só quando o pedido não tem conta ou a loja tem uma conta de iFood só. */
export async function resolvedorItemExterno(supabase: SupabaseClient, lojaId: string, produtos: { id: unknown; ifood_item_id?: unknown }[]) {
  const [vinc, contas] = await Promise.all([
    supabase.from("produto_vinculos_externos").select("integracao_id, item_externo_id, produto_id").eq("loja_id", lojaId).eq("tipo", "item").neq("origem", "sugerido"),
    supabase.from("loja_integracoes").select("id").eq("loja_id", lojaId).eq("provedor", "ifood"),
  ]);
  const porConta = new Map((vinc.data ?? []).map((v) => [`${v.integracao_id}|${v.item_externo_id}`, v.produto_id as string]));
  const legado = new Map(produtos.filter((p) => p.ifood_item_id).map((p) => [p.ifood_item_id as string, p.id as string]));
  const umaConta = (contas.data ?? []).length <= 1;
  return (itemId: string | null, integracaoId: string | null | undefined): string | undefined => {
    if (!itemId) return undefined;
    return porConta.get(`${integracaoId}|${itemId}`) ?? (!integracaoId || umaConta ? legado.get(itemId) : undefined);
  };
}
