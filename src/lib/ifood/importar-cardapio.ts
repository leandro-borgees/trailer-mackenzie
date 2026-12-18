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
}

export interface PreviaImportacao {
  itens: ItemPrevia[];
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

/** Cardápio de delivery (contexto DEFAULT) da loja conectada, já mapeado. */
/** A importação de cardápio ainda atende UMA conta do iFood por loja: `produtos.ifood_item_id` é um só por produto
 * e os grupos/opções são substituídos a cada importação. Com 2+ contas conectadas ela recusa em vez de misturar
 * os cardápios (o vínculo por conta, `produto_vinculos_externos`, já existe pra baixa de estoque). */
async function buscarCatalogo(lojaId: string) {
  const supabase = createServiceRoleClient();
  const { data: contas, error } = await supabase
    .from("loja_integracoes")
    .select("id, merchant_id, status")
    .eq("loja_id", lojaId)
    .eq("provedor", "ifood")
    .eq("status", "conectada")
    .not("merchant_id", "is", null);
  if (error) throw error;
  if ((contas ?? []).length > 1) {
    throw new ErroIfood("Importar cardápio ainda funciona com uma conta do iFood por loja. Desconecte as outras para importar.", 409);
  }
  const integracao = contas?.[0];
  if (!integracao) throw new ErroIfood("Conecte a loja ao iFood primeiro.", 409);
  const conexao = comoConexaoId(integracao.id as string);

  const merchantId = integracao.merchant_id as string;
  const catalogos = await ifoodFetch<CatalogoIfood[]>(conexao, `/catalog/v2.0/merchants/${merchantId}/catalogs`);
  const catalogo = catalogos?.find((c) => c.context?.includes("DEFAULT")) ?? catalogos?.[0];
  if (!catalogo) throw new ErroIfood("Nenhum catálogo encontrado no iFood.", 404);

  const categorias = await ifoodFetch<unknown>(
    conexao,
    `/catalog/v2.0/merchants/${merchantId}/catalogs/${catalogo.catalogId}/categories?includeItems=true`,
  );
  return { ...mapearCatalogoIfood(categorias), conexaoId: integracao.id as string };
}

async function lerExistentes(lojaId: string): Promise<Map<string, ProdutoExistente>> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("produtos")
    .select(
      "id, ifood_item_id, nome, descricao, categoria, preco, imagem_url, produto_grupos(ifood_grupo_id, nome, minimo, maximo, produto_opcoes(ifood_opcao_id, nome, preco, disponivel))",
    )
    .eq("loja_id", lojaId)
    .not("ifood_item_id", "is", null);
  if (error) throw error;
  return new Map((data as unknown as ProdutoExistente[]).map((p) => [p.ifood_item_id, p]));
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

/** O que a importação faria, sem gravar nada. */
export async function previaImportacao(lojaId: string): Promise<PreviaImportacao> {
  const [catalogo, existentes] = await Promise.all([buscarCatalogo(lojaId), lerExistentes(lojaId)]);
  const idsNoIfood = new Set(catalogo.produtos.map((p) => p.ifood_item_id));

  return {
    itens: catalogo.produtos.map((p) => ({
      nome: p.nome,
      categoria: p.categoria,
      preco: p.preco,
      grupos: p.grupos.length,
      situacao: situacao(p, existentes.get(p.ifood_item_id)),
    })),
    removidos: [...existentes.values()].filter((e) => !idsNoIfood.has(e.ifood_item_id)).map((e) => e.nome),
    avisos: catalogo.avisos,
  };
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
  const [catalogo, existentes] = await Promise.all([buscarCatalogo(lojaId), lerExistentes(lojaId)]);
  const supabase = createServiceRoleClient();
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
          .insert({ ...campos, loja_id: lojaId, ifood_item_id: produto.ifood_item_id, ativo: false, rascunho: true, disponivel_hoje: produto.disponivel })
          .select("id")
          .single();
        if (error) throw error;
        produtoId = data.id as string;
      }
      // vínculo por conta (usado na baixa de estoque do pedido dessa conta). Antes da migration A a tabela não
      // existe: o erro é ignorado e vale a coluna antiga.
      const { error: erroVinculo } = await supabase
        .from("produto_vinculos_externos")
        .upsert({ loja_id: lojaId, integracao_id: catalogo.conexaoId, item_externo_id: produto.ifood_item_id, produto_id: produtoId }, { onConflict: "integracao_id,item_externo_id" });
      if (erroVinculo && erroVinculo.code !== "42P01" && erroVinculo.code !== "PGRST205") throw erroVinculo;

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
