import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { produtosMock } from "@/lib/mock/produtos";
import { aplicarPromocoes } from "@/lib/promocoes/aplicar";
import { getPromocoesVigentes } from "@/lib/data/promocoes";
import type { Produto, ProdutoTamanho } from "@/lib/types";

interface ProdutoRow extends Omit<Produto, "tamanhos"> {
  produto_tamanhos: ProdutoTamanho[] | null;
}

function comTamanhosOrdenados(row: ProdutoRow): Produto {
  const { produto_tamanhos, ...produto } = row;
  return { ...produto, tamanhos: [...(produto_tamanhos ?? [])].sort((a, b) => a.ordem - b.ordem) };
}

export async function getProdutos(lojaId: string): Promise<Produto[]> {
  if (!isSupabaseConfigured) return produtosMock;

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("produtos")
    .select("*, produto_tamanhos(*)")
    .eq("loja_id", lojaId)
    .eq("ativo", true)
    .order("nome");

  if (error) throw error;
  const promocoes = await getPromocoesVigentes(lojaId);
  return aplicarPromocoes((data as ProdutoRow[]).map(comTamanhosOrdenados), promocoes);
}

export async function getProduto(id: string, lojaId: string): Promise<Produto | undefined> {
  if (!isSupabaseConfigured) return produtosMock.find((p) => p.id === id);

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("produtos")
    .select("*, produto_tamanhos(*)")
    .eq("id", id)
    .eq("loja_id", lojaId)
    .eq("ativo", true)
    .maybeSingle();

  if (error) throw error;
  if (!data) return undefined;
  const promocoes = await getPromocoesVigentes(lojaId);
  return aplicarPromocoes([comTamanhosOrdenados(data as ProdutoRow)], promocoes)[0];
}
