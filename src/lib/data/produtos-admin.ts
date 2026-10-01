"use client";

import type { Produto, ProdutoGrupo, ProdutoTamanho } from "@/lib/types";
import { limparRascunho, type GrupoRascunho } from "@/lib/complementos";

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
  const { error } = await supabase.from("produtos").update({ ativo: false, rascunho: false }).eq("id", id);
  if (error) throw error;
}

// Publica um rascunho importado do iFood: passa a aparecer no cardápio do cliente.
export async function publicarProdutoSupabase(id: string): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("produtos").update({ ativo: true, rascunho: false }).eq("id", id);
  if (error) throw error;
}

// Salva os grupos de complementos do produto comparando com o que já existe
// (atualiza os que têm id, cria os novos, apaga os que saíram) — assim os
// vínculos com o iFood e os ids dos que ficaram são preservados. A RLS deixa
// só o admin da loja dona do produto escrever.
export async function salvarComplementosSupabase(produtoId: string, rascunho: GrupoRascunho[]): Promise<ProdutoGrupo[]> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const grupos = limparRascunho(rascunho);

  const { data: atuais, error: erroLeitura } = await supabase
    .from("produto_grupos")
    .select("id, produto_opcoes(id)")
    .eq("produto_id", produtoId);
  if (erroLeitura) throw erroLeitura;

  const idsMantidos = new Set(grupos.map((g) => g.id).filter(Boolean));
  const gruposRemovidos = (atuais ?? []).map((g) => g.id as string).filter((id) => !idsMantidos.has(id));
  if (gruposRemovidos.length > 0) {
    const { error } = await supabase.from("produto_grupos").delete().in("id", gruposRemovidos);
    if (error) throw error;
  }

  for (const [ordem, g] of grupos.entries()) {
    const campos = { nome: g.nome, minimo: Number(g.minimo), maximo: Number(g.maximo), ordem };
    let grupoId = g.id;
    if (grupoId) {
      const { error } = await supabase.from("produto_grupos").update(campos).eq("id", grupoId);
      if (error) throw error;
    } else {
      const { data, error } = await supabase.from("produto_grupos").insert({ ...campos, produto_id: produtoId }).select("id").single();
      if (error) throw error;
      grupoId = data.id as string;
    }

    const opcoesAtuais = ((atuais ?? []).find((a) => a.id === grupoId)?.produto_opcoes ?? []) as { id: string }[];
    const opcoesMantidas = new Set(g.opcoes.map((o) => o.id).filter(Boolean));
    const opcoesRemovidas = opcoesAtuais.map((o) => o.id).filter((id) => !opcoesMantidas.has(id));
    if (opcoesRemovidas.length > 0) {
      const { error } = await supabase.from("produto_opcoes").delete().in("id", opcoesRemovidas);
      if (error) throw error;
    }

    for (const [i, o] of g.opcoes.entries()) {
      const camposOpcao = { nome: o.nome, preco: Number(o.preco), disponivel: o.disponivel, ordem: i };
      const { error } = o.id
        ? await supabase.from("produto_opcoes").update(camposOpcao).eq("id", o.id)
        : await supabase.from("produto_opcoes").insert({ ...camposOpcao, grupo_id: grupoId });
      if (error) throw error;
    }
  }

  const { data: salvos, error: erroFinal } = await supabase
    .from("produto_grupos")
    .select("*, produto_opcoes(*)")
    .eq("produto_id", produtoId)
    .order("ordem");
  if (erroFinal) throw erroFinal;

  return (salvos ?? []).map(({ produto_opcoes, ...g }) => ({
    ...g,
    opcoes: [...((produto_opcoes ?? []) as ProdutoGrupo["opcoes"])].sort((a, b) => a.ordem - b.ordem),
  })) as ProdutoGrupo[];
}

// Salva nome/preço dos tamanhos de um produto: atualiza os que têm id, cria os novos.
// Nunca apaga tamanho (pedidos antigos apontam pra ele). O `preco` do produto vira o
// do menor tamanho (fallback de exibição, igual ao cadastro). Devolve a lista salva.
export async function atualizarTamanhosSupabase(
  produtoId: string,
  tamanhos: { id?: string; nome: string; preco: number }[],
): Promise<ProdutoTamanho[]> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  for (const [ordem, t] of tamanhos.entries()) {
    const { error } = t.id
      ? await supabase.from("produto_tamanhos").update({ nome: t.nome, preco: t.preco, ordem }).eq("id", t.id)
      : await supabase.from("produto_tamanhos").insert({ produto_id: produtoId, nome: t.nome, preco: t.preco, ordem });
    if (error) throw error;
  }

  const { error: erroPreco } = await supabase
    .from("produtos")
    .update({ preco: Math.min(...tamanhos.map((t) => t.preco)) })
    .eq("id", produtoId);
  if (erroPreco) throw erroPreco;

  const { data, error } = await supabase.from("produto_tamanhos").select("*").eq("produto_id", produtoId).order("ordem");
  if (error) throw error;
  return (data ?? []) as ProdutoTamanho[];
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
