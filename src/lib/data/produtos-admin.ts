"use client";

import type { Produto } from "@/lib/types";

const BUCKET_IMAGENS = "produtos-imagens";

export async function inserirProdutoSupabase(input: {
  nome: string;
  categoria: string;
  preco: number;
  descricao?: string | null;
  imagem_url?: string | null;
}): Promise<Produto> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { data, error } = await supabase
    .from("produtos")
    .insert({
      nome: input.nome,
      categoria: input.categoria,
      preco: input.preco,
      descricao: input.descricao?.trim() || null,
      imagem_url: input.imagem_url ?? null,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

// Sobe a foto pro bucket público `produtos-imagens` e devolve a URL pública
// (RLS do bucket só deixa admin subir arquivo — ver migration storage_bucket_imagens_produtos).
export async function uploadImagemProdutoSupabase(arquivo: File): Promise<string> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const extensao = arquivo.name.split(".").pop() || "jpg";
  const caminho = `${crypto.randomUUID()}.${extensao}`;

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
