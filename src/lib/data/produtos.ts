import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { produtosMock } from "@/lib/mock/produtos";
import { aplicarPromocoes } from "@/lib/promocoes/aplicar";
import { getPromocoesVigentes } from "@/lib/data/promocoes";
import type { Produto, ProdutoGrupo, ProdutoOpcao, ProdutoTamanho } from "@/lib/types";

interface GrupoRow extends Omit<ProdutoGrupo, "opcoes"> {
  produto_opcoes: ProdutoOpcao[] | null;
}

interface ProdutoRow extends Omit<Produto, "tamanhos" | "grupos"> {
  produto_tamanhos: ProdutoTamanho[] | null;
  produto_grupos: GrupoRow[] | null;
}

const SELECT_PRODUTO = "*, produto_tamanhos(*), produto_grupos(*, produto_opcoes(*))";

function comTamanhosOrdenados(row: ProdutoRow): Produto {
  const { produto_tamanhos, produto_grupos, ...produto } = row;
  return {
    ...produto,
    tamanhos: [...(produto_tamanhos ?? [])].sort((a, b) => a.ordem - b.ordem),
    grupos: [...(produto_grupos ?? [])]
      .sort((a, b) => a.ordem - b.ordem)
      .map(({ produto_opcoes, ...grupo }) => ({
        ...grupo,
        opcoes: [...(produto_opcoes ?? [])].sort((a, b) => a.ordem - b.ordem),
      })),
  };
}

export async function getProdutos(lojaId: string, opcoes: { incluirRascunhos?: boolean } = {}): Promise<Produto[]> {
  if (!isSupabaseConfigured) return produtosMock;

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("produtos")
    .select(SELECT_PRODUTO)
    .eq("loja_id", lojaId)
    // painel do lojista também vê os rascunhos importados (ativo = false, rascunho = true)
    .or(opcoes.incluirRascunhos ? "ativo.eq.true,rascunho.eq.true" : "ativo.eq.true")
    .order("nome");

  if (error) throw error;
  const promocoes = await getPromocoesVigentes(lojaId);
  return aplicarPromocoes((data as ProdutoRow[]).map(comTamanhosOrdenados), promocoes);
}

// Soma quantidade vendida por produto (pedidos pagos, exclui aguardando
// pagamento e cancelado) — usado pra ordenar o cardápio do admin pelos
// produtos que mais vendem.
export async function getVendasPorProduto(lojaId: string): Promise<Record<string, number>> {
  if (!isSupabaseConfigured) return {};

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pedido_itens")
    .select("produto_id, quantidade, pedidos!inner(loja_id, status)")
    .eq("pedidos.loja_id", lojaId)
    .not("pedidos.status", "in", "(aguardando_pagamento,cancelado)");

  if (error) throw error;

  const contagem: Record<string, number> = {};
  for (const item of data as { produto_id: string; quantidade: number }[]) {
    contagem[item.produto_id] = (contagem[item.produto_id] ?? 0) + item.quantidade;
  }
  return contagem;
}

export async function getProduto(id: string, lojaId: string): Promise<Produto | undefined> {
  if (!isSupabaseConfigured) return produtosMock.find((p) => p.id === id);

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("produtos")
    .select(SELECT_PRODUTO)
    .eq("id", id)
    .eq("loja_id", lojaId)
    .eq("ativo", true)
    .maybeSingle();

  if (error) throw error;
  if (!data) return undefined;
  const promocoes = await getPromocoesVigentes(lojaId);
  return aplicarPromocoes([comTamanhosOrdenados(data as ProdutoRow)], promocoes)[0];
}
