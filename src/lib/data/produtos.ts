import { modoDemo, vazia } from "@/lib/mock/demo/modo";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { produtosMock } from "@/lib/mock/produtos";
import { aplicarPromocoes } from "@/lib/promocoes/aplicar";
import { getPromocoesVigentes } from "@/lib/data/promocoes";
import { aplicarIndisponiveis, type Indisponiveis } from "@/lib/insumos/disponibilidade";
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

// O que falta de ingrediente agora. Falha aqui não derruba o cardápio: o checkout confere de novo no banco.
async function semIngrediente(lojaId: string, produtos: Produto[]): Promise<Produto[]> {
  const { createClient } = await import("@/lib/supabase/server");
  const { data, error } = await (await createClient()).rpc("insumos_indisponiveis", { p_loja_id: lojaId });
  if (error) {
    console.error("insumos_indisponiveis:", error.message);
    return produtos;
  }
  return aplicarIndisponiveis(produtos, data as Indisponiveis);
}

/** `paraCliente` marca como indisponível o que não tem ingrediente; o painel vê só a pausa do lojista. */
export async function getProdutos(lojaId: string, opcoes: { incluirRascunhos?: boolean; paraCliente?: boolean } = {}): Promise<Produto[]> {
  if (modoDemo && vazia(lojaId)) return [];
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
  const produtos = aplicarPromocoes((data as ProdutoRow[]).map(comTamanhosOrdenados), promocoes);
  return opcoes.paraCliente ? semIngrediente(lojaId, produtos) : produtos;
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

export async function getProduto(id: string, lojaId: string, opcoes: { paraCliente?: boolean } = {}): Promise<Produto | undefined> {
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
  const produtos = aplicarPromocoes([comTamanhosOrdenados(data as ProdutoRow)], promocoes);
  return (opcoes.paraCliente ? await semIngrediente(lojaId, produtos) : produtos)[0];
}
