"use client";

import type { Produto, ProdutoGrupo, ProdutoTamanho } from "@/lib/types";
import { limparRascunho, type GrupoRascunho } from "@/lib/complementos";
import { numeroDigitado } from "@/lib/numero";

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

// Duplica um produto já cadastrado (nome, preço/tamanhos, descrição, foto e
// complementos) como um novo produto ativo "<nome> (cópia)" — pra reaproveitar
// um cadastro pronto em vez de montar tudo de novo. Nunca copia vínculo com o
// iFood (ifood_item_id da linha, ifood_grupo_id/ifood_opcao_id dos complementos):
// a cópia é só do Trailler até o lojista decidir enviar ela também.
export async function duplicarProdutoSupabase(lojaId: string, produto: Produto): Promise<Produto> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { data: novo, error } = await supabase
    .from("produtos")
    .insert({
      loja_id: lojaId,
      nome: `${produto.nome} (cópia)`,
      categoria: produto.categoria,
      preco: produto.preco,
      descricao: produto.descricao,
      imagem_url: produto.imagem_url,
      // a cópia nasce no mesmo estado do original (pausado continua pausado,
      // desativado continua desativado) — reportado como bug 29/12/2026.
      disponivel_hoje: produto.disponivel_hoje,
      ativo: produto.ativo,
    })
    .select()
    .single();
  if (error) throw error;

  // Tamanhos e complementos são gravados em chamadas separadas (não há uma transação
  // só pra tudo). Se uma delas falhar, nunca deixa pra trás uma cópia pela metade
  // (poucos grupos, sem tamanho): apaga o produto recém-criado e devolve o erro, pra
  // o lojista tentar de novo e ou sair tudo certo, ou não sobrar nada.
  try {
    const tamanhos = produto.tamanhos && produto.tamanhos.length > 0
      ? await atualizarTamanhosSupabase(novo.id, produto.tamanhos.map((t) => ({ nome: t.nome, preco: t.preco })))
      : [];

    const grupos = produto.grupos && produto.grupos.length > 0
      ? await salvarComplementosSupabase(
          lojaId,
          novo.id,
          produto.grupos.map((g) => ({
            nome: g.nome,
            minimo: String(g.minimo),
            maximo: String(g.maximo),
            opcoes: g.opcoes.map((o) => ({ nome: o.nome, preco: String(o.preco), disponivel: o.disponivel, imagem_url: o.imagem_url ?? null })),
          })),
        )
      : [];

    return { ...novo, tamanhos, grupos };
  } catch (e) {
    await supabase.from("produtos").delete().eq("id", novo.id);
    throw e;
  }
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

// Só a foto, sem mexer em mais nada do produto — usado na importação de fotos em lote
// (item "Fotos dos produtos" do relatório BigDim->TeiFood, 29/12/2026).
export async function atualizarImagemProdutoSupabase(id: string, imagemUrl: string): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("produtos").update({ imagem_url: imagemUrl }).eq("id", id);
  if (error) throw error;
}

export async function atualizarDisponibilidadeSupabase(id: string, disponivelHoje: boolean): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("produtos").update({ disponivel_hoje: disponivelHoje }).eq("id", id);
  if (error) throw error;
}

// Grava a posição manual (0..n-1) de cada produto dentro de uma categoria, depois de
// mover um pra cima/baixo (ver src/lib/cardapio/ordenar.ts). Daí em diante a categoria
// inteira passa a ordenar pela posição salva, em vez de "mais vendido primeiro".
export async function salvarOrdemProdutosSupabase(itens: { id: string; ordem: number }[]): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  await Promise.all(
    itens.map(async ({ id, ordem }) => {
      const { error } = await supabase.from("produtos").update({ ordem }).eq("id", id);
      if (error) throw error;
    }),
  );
}

// Grava a ordem das categorias escolhida pelo lojista (Cardápio > mover categoria).
export async function salvarOrdemCategoriasSupabase(lojaId: string, ordem: string[]): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("loja_config").update({ ordem_categorias: ordem }).eq("loja_id", lojaId);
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
export async function salvarComplementosSupabase(lojaId: string, produtoId: string, rascunho: GrupoRascunho[]): Promise<ProdutoGrupo[]> {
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

  // Cada grupo (e, dentro dele, cada opção) é independente dos demais: rodar em paralelo em vez
  // de aguardar um de cada vez é o que torna rápido salvar um produto com muitos complementos
  // (relatório de limitações da migração BigDim->TeiFood, 29/12/2026, item 9 — "Cadastrando..."
  // levava dezenas de segundos com 50-100+ opções).
  await Promise.all(
    grupos.map(async (g, ordem) => {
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

      await Promise.all(
        g.opcoes.map(async (o, i) => {
          // `imagem_url` só entra quando há foto nova: sem foto a gravação fica como antes
          const foto = o.imagemArquivo ? { imagem_url: await uploadImagemProdutoSupabase(lojaId, o.imagemArquivo) } : {};
          const camposOpcao = {
            nome: o.nome,
            preco: numeroDigitado(o.preco),
            disponivel: o.disponivel,
            ordem: i,
            limite_repeticao: o.limite?.trim() ? Number(o.limite) : null,
            ...foto,
          };
          const { error } = o.id
            ? await supabase.from("produto_opcoes").update(camposOpcao).eq("id", o.id)
            : await supabase.from("produto_opcoes").insert({ ...camposOpcao, grupo_id: grupoId });
          if (error) throw error;
        }),
      );
    }),
  );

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
  },
): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("produtos").update(campos).eq("id", id);
  if (error) throw error;
}
