import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { comoConexaoId } from "@/lib/integracoes/conexoes";
import { ifoodFetch } from "./client";
import { ErroIfood } from "./config";
import { mapearCatalogoIfood, type GrupoImportado, type ProdutoImportado } from "./catalogo-mapper";

interface CatalogoIfood {
  catalogId: string;
  context?: string[];
  status?: string;
}

export type SituacaoItem = "novo" | "atualizado" | "igual";

export interface ItemPrevia {
  nome: string;
  categoria: string;
  preco: number;
  grupos: number;
  situacao: SituacaoItem;
  /** nome igual ao de um produto local sem vínculo: nome igual NÃO prova que é o mesmo produto */
  conflito: boolean;
}

export interface PreviaImportacao {
  fonte: FonteCatalogo;
  /** true = nenhuma conta estava marcada como fonte (a única conta conectada vale) */
  fonteImplicita: boolean;
  contas: { id: string; nome: string; fonte: boolean }[];
  campos: string[];
  itens: ItemPrevia[];
  conflitos: string[];
  /** itens vinculados à fonte que não aparecem mais no catálogo dela: ficam para revisão, nunca são removidos */
  removidos: string[];
  avisos: string[];
}

interface ProdutoExistente {
  id: string;
  ifood_item_id: string;
  nome: string;
  descricao: string | null;
  categoria: string | null;
  preco: number;
  imagem_url: string | null;
  produto_grupos: { ifood_grupo_id: string | null; nome: string; minimo: number; maximo: number; produto_opcoes: { ifood_opcao_id: string | null; nome: string; preco: number; disponivel: boolean }[] }[];
}

export interface FonteCatalogo {
  id: string;
  nome: string;
}

export interface ContaCatalogo {
  id: string;
  merchant_id: string;
  nome: string;
  fonte: boolean;
}

const nomeConta = (c: { merchant_nome?: string | null; nome_curto?: string | null }) => c.nome_curto?.trim() || c.merchant_nome?.trim() || "Conta do iFood";

/** Contas do iFood da loja que podem fornecer catálogo (conectadas, com merchant). Só aqui existe módulo Catalog:
 * a capacidade real depende de `IFOOD_MODULOS_ATIVOS` (checado nas rotas). */
export async function contasCatalogo(lojaId: string): Promise<ContaCatalogo[]> {
  const { data, error } = await createServiceRoleClient()
    .from("loja_integracoes")
    .select("id, merchant_id, merchant_nome, nome_curto, fonte_catalogo")
    .eq("loja_id", lojaId)
    .eq("provedor", "ifood")
    .eq("status", "conectada")
    .not("merchant_id", "is", null)
    .order("criado_em");
  if (error) throw error;
  return (data ?? []).map((c) => ({ id: c.id as string, merchant_id: c.merchant_id as string, nome: nomeConta(c), fonte: !!c.fonte_catalogo }));
}

/** Fonte de importação da loja: a conta marcada; sem marca, a única conta conectada. Com 2+ e nenhuma marcada, o
 * lojista precisa escolher (nunca adivinhamos). */
export async function resolverFonte(lojaId: string): Promise<ContaCatalogo & { implicita: boolean }> {
  const contas = await contasCatalogo(lojaId);
  const marcada = contas.find((c) => c.fonte);
  if (marcada) return { ...marcada, implicita: false };
  if (contas.length === 1) return { ...contas[0], implicita: true };
  if (contas.length === 0) throw new ErroIfood("Conecte a loja ao iFood primeiro (ou a fonte atual está desconectada).", 409);
  throw new ErroIfood("Escolha qual conta do iFood é a fonte do cardápio antes de importar.", 409);
}

export async function lerCatalogoDaConta(conta: ContaCatalogo) {
  const conexao = comoConexaoId(conta.id);
  const catalogos = await ifoodFetch<CatalogoIfood[]>(conexao, `/catalog/v2.0/merchants/${conta.merchant_id}/catalogs`);
  const catalogo = catalogos?.find((c) => c.context?.includes("DEFAULT")) ?? catalogos?.[0];
  if (!catalogo) throw new ErroIfood("Nenhum catálogo encontrado no iFood.", 404);
  const categorias = await ifoodFetch<unknown>(
    conexao,
    `/catalog/v2.0/merchants/${conta.merchant_id}/catalogs/${catalogo.catalogId}/categories?includeItems=true`,
  );
  return { ...mapearCatalogoIfood(categorias), conexaoId: conta.id };
}

/** Cardápio de delivery (contexto DEFAULT) da FONTE da loja, já mapeado. */
async function buscarCatalogo(lojaId: string) {
  const fonte = await resolverFonte(lojaId);
  return { ...(await lerCatalogoDaConta(fonte)), fonte };
}

const SELECAO_PRODUTO =
  "id, ifood_item_id, nome, descricao, categoria, preco, imagem_url, produto_grupos(ifood_grupo_id, nome, minimo, maximo, produto_opcoes(ifood_opcao_id, nome, preco, disponivel))";

/** Produtos locais já ligados à conta (identidade = vínculo da conexão, NUNCA o nome). Produto antigo só com a coluna
 * `ifood_item_id` conta como dessa conta quando ela é a única do iFood na loja (é o que a importação antiga gravava). */
async function lerExistentes(lojaId: string, conexaoId: string, unicaConta: boolean): Promise<Map<string, ProdutoExistente>> {
  const supabase = createServiceRoleClient();
  const { data: vinculos, error } = await supabase
    .from("produto_vinculos_externos")
    .select(`item_externo_id, produtos!inner(${SELECAO_PRODUTO})`)
    .eq("loja_id", lojaId)
    .eq("integracao_id", conexaoId)
    .eq("tipo", "item");
  if (error) throw error;
  const mapa = new Map<string, ProdutoExistente>();
  for (const v of (vinculos ?? []) as unknown as { item_externo_id: string; produtos: ProdutoExistente }[]) {
    mapa.set(v.item_externo_id, { ...v.produtos, ifood_item_id: v.item_externo_id });
  }
  if (unicaConta) {
    const { data: legado, error: erroLegado } = await supabase.from("produtos").select(SELECAO_PRODUTO).eq("loja_id", lojaId).not("ifood_item_id", "is", null);
    if (erroLegado) throw erroLegado;
    for (const p of (legado ?? []) as unknown as ProdutoExistente[]) if (!mapa.has(p.ifood_item_id)) mapa.set(p.ifood_item_id, p);
  }
  return mapa;
}

const assinaturaGrupos = (grupos: { ifood_grupo_id: string | null; nome: string; minimo: number; maximo: number; opcoes: { ifood_opcao_id: string | null; nome: string; preco: number; disponivel: boolean }[] }[]) =>
  JSON.stringify(
    grupos
      .map((g) => [g.ifood_grupo_id, g.nome, g.minimo, g.maximo, g.opcoes.map((o) => [o.ifood_opcao_id, o.nome, Number(o.preco), o.disponivel]).sort()])
      .sort(),
  );

function situacao(novo: ProdutoImportado, atual: ProdutoExistente | undefined): SituacaoItem {
  if (!atual) return "novo";
  const gruposAtuais = atual.produto_grupos.map((g) => ({ ...g, opcoes: g.produto_opcoes }));
  const igual =
    atual.nome === novo.nome &&
    (atual.descricao ?? null) === novo.descricao &&
    (atual.categoria ?? null) === novo.categoria &&
    Number(atual.preco) === novo.preco &&
    // sem imagem no iFood, a foto que o lojista subiu aqui fica como está.
    (novo.imagem_url === null || (atual.imagem_url ?? null) === novo.imagem_url) &&
    assinaturaGrupos(gruposAtuais) === assinaturaGrupos(novo.grupos);
  return igual ? "igual" : "atualizado";
}

/** Campos que a importação ATUALIZA nos produtos já vinculados. O resto (estoque, ficha técnica, custos, pausa manual,
 * disponível hoje, ativo) nunca é tocado. */
export const CAMPOS_ATUALIZADOS = ["nome", "descrição", "categoria", "preço", "foto (só se o iFood tiver)", "variações e adicionais (grupos e opções são substituídos)"];

/** O que a importação faria, sem gravar nada. */
export async function previaImportacao(lojaId: string): Promise<PreviaImportacao> {
  const catalogo = await buscarCatalogo(lojaId);
  const contas = await contasCatalogo(lojaId);
  const existentes = await lerExistentes(lojaId, catalogo.fonte.id, contas.length === 1);
  const idsNoIfood = new Set(catalogo.produtos.map((p) => p.ifood_item_id));
  const nomesLocais = await nomesDeProdutosLocais(lojaId);
  const itens = catalogo.produtos.map((p) => {
    const atual = existentes.get(p.ifood_item_id);
    return {
      nome: p.nome,
      categoria: p.categoria,
      preco: p.preco,
      grupos: p.grupos.length,
      situacao: situacao(p, atual),
      // item novo cujo nome já existe como produto local SEM vínculo: a importação criaria outro produto.
      conflito: !atual && nomesLocais.has(p.nome.trim().toLowerCase()),
    };
  });
  return {
    fonte: { id: catalogo.fonte.id, nome: catalogo.fonte.nome },
    fonteImplicita: catalogo.fonte.implicita,
    contas: contas.map((c) => ({ id: c.id, nome: c.nome, fonte: c.id === catalogo.fonte.id })),
    campos: CAMPOS_ATUALIZADOS,
    itens,
    conflitos: itens.filter((i) => i.conflito).map((i) => i.nome),
    removidos: [...existentes.values()].filter((e) => !idsNoIfood.has(e.ifood_item_id)).map((e) => e.nome),
    avisos: catalogo.avisos,
  };
}

async function nomesDeProdutosLocais(lojaId: string): Promise<Set<string>> {
  const { data, error } = await createServiceRoleClient().from("produtos").select("nome").eq("loja_id", lojaId);
  if (error) throw error;
  return new Set((data ?? []).map((p) => String(p.nome).trim().toLowerCase()));
}

export interface ResultadoImportacao {
  criados: number;
  atualizados: number;
  iguais: number;
  erros: string[];
}

/** Grava: upsert por (loja, item do iFood). Preserva `ativo`, `disponivel_hoje`
 * e estoque de produto que já existia; produto novo entra como RASCUNHO (inativo
 * no cardápio, visível no painel: o lojista revisa preços e publica). Grupos/opções do produto são substituídos. */
export async function importarCardapio(lojaId: string): Promise<ResultadoImportacao> {
  const catalogo = await buscarCatalogo(lojaId);
  const contas = await contasCatalogo(lojaId);
  const existentes = await lerExistentes(lojaId, catalogo.fonte.id, contas.length === 1);
  const supabase = createServiceRoleClient();
  // primeira importação sem fonte marcada: grava qual é a fonte (a troca depois é explícita)
  if (catalogo.fonte.implicita) {
    await supabase.rpc("integracao_definir_fonte_catalogo", { p_loja_id: lojaId, p_nova: catalogo.fonte.id, p_esperada: null, p_usuario: null });
  }
  const resultado: ResultadoImportacao = { criados: 0, atualizados: 0, iguais: 0, erros: [] };

  for (const produto of catalogo.produtos) {
    const atual = existentes.get(produto.ifood_item_id);
    const estado = situacao(produto, atual);
    if (estado === "igual") {
      resultado.iguais++;
      continue;
    }

    try {
      const campos = {
        nome: produto.nome,
        descricao: produto.descricao,
        categoria: produto.categoria,
        preco: produto.preco,
        ...(produto.imagem_url ? { imagem_url: produto.imagem_url } : {}),
      };

      let produtoId = atual?.id;
      if (produtoId) {
        const { error } = await supabase.from("produtos").update(campos).eq("id", produtoId).eq("loja_id", lojaId);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from("produtos")
          .insert({ ...campos, loja_id: lojaId, ifood_item_id: contas.length === 1 ? produto.ifood_item_id : null, ativo: false, rascunho: true, disponivel_hoje: produto.disponivel })
          .select("id")
          .single();
        if (error) throw error;
        produtoId = data.id as string;
      }
      // identidade do produto importado = vínculo da conta fonte (o mesmo item reimportado cai no mesmo produto)
      const { error: erroVinculo } = await supabase
        .from("produto_vinculos_externos")
        .upsert(
          { loja_id: lojaId, integracao_id: catalogo.conexaoId, tipo: "item", item_externo_id: produto.ifood_item_id, produto_id: produtoId, origem: "importado" },
          { onConflict: "integracao_id,tipo,item_externo_id", ignoreDuplicates: !!atual },
        );
      if (erroVinculo) throw erroVinculo;

      await substituirGrupos(produtoId, produto.grupos);
      if (atual) resultado.atualizados++;
      else resultado.criados++;
    } catch (e) {
      console.error("[ifood] importar item falhou", produto.nome, e);
      resultado.erros.push(produto.nome);
    }
  }

  return resultado;
}

async function substituirGrupos(produtoId: string, grupos: GrupoImportado[]) {
  const supabase = createServiceRoleClient();
  const { error: erroApagar } = await supabase.from("produto_grupos").delete().eq("produto_id", produtoId);
  if (erroApagar) throw erroApagar;
  if (grupos.length === 0) return;

  const { data: criados, error } = await supabase
    .from("produto_grupos")
    .insert(
      grupos.map((g) => ({ produto_id: produtoId, nome: g.nome, minimo: g.minimo, maximo: g.maximo, ordem: g.ordem, ifood_grupo_id: g.ifood_grupo_id })),
    )
    .select("id, ifood_grupo_id");
  if (error) throw error;

  const idPorGrupoIfood = new Map((criados ?? []).map((c) => [c.ifood_grupo_id as string, c.id as string]));
  const opcoes = grupos.flatMap((g) =>
    g.opcoes.map((o) => ({
      grupo_id: idPorGrupoIfood.get(g.ifood_grupo_id),
      nome: o.nome,
      preco: o.preco,
      disponivel: o.disponivel,
      ordem: o.ordem,
      ifood_opcao_id: o.ifood_opcao_id,
    })),
  );
  if (opcoes.length === 0) return;
  const { error: erroOpcoes } = await supabase.from("produto_opcoes").insert(opcoes);
  if (erroOpcoes) throw erroOpcoes;
}
