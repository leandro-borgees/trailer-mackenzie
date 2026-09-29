"use client";

import type { Produto } from "@/lib/types";

const BUCKET_IMAGENS = "produtos-imagens";

export async function inserirProdutoSupabase(
  lojaId: string,
  input: {
    nome: string;
    categoria: string;
    preco: number;
    descricao?: string | null;
    imagem_url?: string | null;
    tamanhos?: { nome: string; preco: number }[];
    gerenciar_estoque?: boolean;
    estoque_quantidade?: number | null;
  },
): Promise<Produto> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  // com tamanhos, `preco` na linha do produto vira só um fallback de exibição
  // (o menor tamanho) — o preço de verdade cobrado é sempre o do tamanho
  // escolhido, resolvido no servidor (ver função criar_pedido).
  const temTamanhos = (input.tamanhos?.length ?? 0) > 0;
  const preco = temTamanhos ? Math.min(...input.tamanhos!.map((t) => t.preco)) : input.preco;

  const { data, error } = await supabase
    .from("produtos")
    .insert({
      loja_id: lojaId,
      nome: input.nome,
      categoria: input.categoria,
      preco,
      descricao: input.descricao?.trim() || null,
      imagem_url: input.imagem_url ?? null,
      gerenciar_estoque: input.gerenciar_estoque ?? false,
      estoque_quantidade: input.gerenciar_estoque ? (input.estoque_quantidade ?? 0) : null,
    })
    .select()
    .single();
  if (error) throw error;

  if (!temTamanhos) return { ...data, tamanhos: [] };

  const { data: tamanhos, error: erroTamanhos } = await supabase
    .from("produto_tamanhos")
    .insert(input.tamanhos!.map((t, ordem) => ({ produto_id: data.id, nome: t.nome, preco: t.preco, ordem })))
    .select();
  if (erroTamanhos) throw erroTamanhos;

  return { ...data, tamanhos: tamanhos ?? [] };
}

// Sobe a foto pro bucket público `produtos-imagens` e devolve a URL pública
// (RLS do bucket exige o prefixo <loja_id>/ no path e só deixa o admin
// daquela loja subir arquivo — ver migration storage_produtos_imagens_por_loja).
export async function uploadImagemProdutoSupabase(lojaId: string, arquivo: File): Promise<string> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const extensao = arquivo.name.split(".").pop() || "jpg";
  const caminho = `${lojaId}/${crypto.randomUUID()}.${extensao}`;

  const { error } = await supabase.storage.from(BUCKET_IMAGENS).upload(caminho, arquivo, {
    contentType: arquivo.type,
  });
  if (error) throw error;

  const {
    data: { publicUrl },
  } = supabase.storage.from(BUCKET_IMAGENS).getPublicUrl(caminho);
  return publicUrl;
}

export async function atualizarDisponibilidadeSupabase(id: string, disponivelHoje: boolean): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("produtos").update({ disponivel_hoje: disponivelHoje }).eq("id", id);
  if (error) throw error;
}

// Desativa em vez de apagar de verdade — um produto já pedido tem
// pedido_itens.produto_id apontando pra ele (sem cascade), então um delete
// físico quebraria pedidos antigos. `ativo = false` já é filtrado pelo
// cardápio do cliente.
export async function removerProdutoSupabase(id: string): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("produtos").update({ ativo: false }).eq("id", id);
  if (error) throw error;
}

// Edição do produto (nome, categoria, descrição, foto e, sem tamanhos, preço).
// Produto com tamanhos mantém o preço de cada tamanho — só os outros campos mudam.
export async function atualizarProdutoSupabase(
  id: string,
  campos: {
    nome: string;
    preco?: number;
    categoria?: string;
    descricao?: string | null;
    imagem_url?: string | null;
    gerenciar_estoque?: boolean;
    estoque_quantidade?: number | null;
  },
): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("produtos").update(campos).eq("id", id);
  if (error) throw error;
}
