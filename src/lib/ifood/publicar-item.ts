// Envia um produto do Trailler ao iFood (categoria + item + complementos). Só servidor. Só roda por clique do lojista.
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { comoConexaoId } from "@/lib/integracoes/conexoes";
import { ifoodFetch, ifoodPost, ifoodPut } from "./client";
import { ErroIfood } from "./config";
import { acharCategoria, corpoDaCategoria, corpoDoItem, nomeDaCategoria, validarItem, type CanalParaIfood, type HorarioParaIfood, type CorpoItemIfood, type ProdutoParaIfood } from "./catalogo-escrita";
import { contasCatalogo, resolverFonte } from "./importar-cardapio";
import { repetirSeTemporario } from "./repetir";
import { paraDataUri, urlDeImagemPermitida } from "./imagem";

export interface ResultadoPublicacao {
  itemId: string;
  categoriaId: string;
  /** false = o produto já estava no iFood e foi atualizado */
  criado: boolean;
}

/** Tudo que fala com o mundo de fora, separado para a regra poder ser testada sem rede nem banco. */
export interface IoPublicacao {
  listarCategorias(): Promise<{ id: string; name: string }[]>;
  criarCategoria(corpo: ReturnType<typeof corpoDaCategoria>): Promise<{ id: string }>;
  /** sobe a foto e devolve o `imagePath` do iFood */
  enviarImagem(url: string, nome: string): Promise<string>;
  enviarItem(corpo: CorpoItemIfood): Promise<void>;
  /** só é chamado DEPOIS de o iFood aceitar o item */
  gravarVinculo(itemId: string, corpo: CorpoItemIfood): Promise<void>;
}

export async function executarPublicacao(produto: ProdutoParaIfood, itemIdExistente: string | undefined, io: IoPublicacao): Promise<ResultadoPublicacao> {
  // valida ANTES de qualquer chamada: produto recusado não cria categoria nem mexe no iFood
  const problemas = validarItem(produto);
  if (problemas.length) throw new Error(problemas.join(" "));
  // fotos ANTES de categoria e item: o PUT apaga o que for omitido, então sem a foto pronta nada é enviado
  const caminhos = new Map<string, string>();
  const foto = async (url: string | null | undefined, nome: string) => {
    if (!url) return undefined;
    if (!caminhos.has(url)) caminhos.set(url, await io.enviarImagem(url, nome));
    return caminhos.get(url);
  };
  const comFotos: ProdutoParaIfood = { ...produto, imagePath: await foto(produto.imagem_url, produto.nome), grupos: [] };
  for (const g of produto.grupos) {
    const opcoes = [];
    for (const o of g.opcoes) opcoes.push({ ...o, imagePath: await foto(o.imagem_url, o.nome) });
    comFotos.grupos.push({ ...g, opcoes });
  }
  const nomeCategoria = nomeDaCategoria(produto);
  const categorias = await repetirSeTemporario(() => io.listarCategorias());
  const existente = acharCategoria(categorias, nomeCategoria);
  // criar categoria NÃO repete sozinho: se o tempo esgotar depois de criada, repetir duplicaria
  const categoria = existente ?? (await io.criarCategoria(corpoDaCategoria(nomeCategoria)));

  const corpo = corpoDoItem(comFotos, categoria.id, itemIdExistente);
  await repetirSeTemporario(() => io.enviarItem(corpo));
  await io.gravarVinculo(corpo.item.id, corpo);
  return { itemId: corpo.item.id, categoriaId: categoria.id, criado: !itemIdExistente };
}

const SELECAO = "id, loja_id, nome, descricao, categoria, preco, disponivel_hoje, ativo, imagem_url, ifood_item_id, produto_tamanhos(nome, preco, ordem), produto_grupos(id, ifood_grupo_id, nome, minimo, maximo, ordem, produto_opcoes(id, ifood_opcao_id, nome, preco, disponivel, ordem, imagem_url))";

type Linha = {
  id: string; nome: string; descricao: string | null; categoria: string | null; preco: number; disponivel_hoje: boolean; ativo: boolean; imagem_url: string | null; ifood_item_id: string | null;
  produto_tamanhos: { nome: string; preco: number; ordem: number }[];
  produto_grupos: { id: string; ifood_grupo_id: string | null; nome: string; minimo: number; maximo: number; ordem: number; produto_opcoes: { id: string; ifood_opcao_id: string | null; nome: string; preco: number; disponivel: boolean; ordem: number; imagem_url: string | null }[] }[];
};

const porOrdem = <T extends { ordem: number }>(a: T[]) => [...a].sort((x, y) => x.ordem - y.ordem);

function paraProduto(l: Linha): ProdutoParaIfood {
  return {
    id: l.id,
    nome: l.nome,
    descricao: l.descricao,
    categoria: l.categoria,
    preco: Number(l.preco),
    disponivel: l.disponivel_hoje,
    imagem_url: l.imagem_url,
    tamanhos: porOrdem(l.produto_tamanhos).map((t) => ({ nome: t.nome, preco: Number(t.preco) })),
    grupos: porOrdem(l.produto_grupos).map((g) => ({
      id: g.id,
      ifood_grupo_id: g.ifood_grupo_id,
      nome: g.nome,
      minimo: g.minimo,
      maximo: g.maximo,
      opcoes: porOrdem(g.produto_opcoes).map((o) => ({ id: o.id, ifood_opcao_id: o.ifood_opcao_id, nome: o.nome, preco: Number(o.preco), disponivel: o.disponivel, imagem_url: o.imagem_url })),
    })),
  };
}

export async function publicarProduto(lojaId: string, produtoId: string, canais: CanalParaIfood[] = [], horarios: HorarioParaIfood[] = []): Promise<ResultadoPublicacao> {
  const supabase = createServiceRoleClient();
  const { data: linha, error } = await supabase.from("produtos").select(SELECAO).eq("id", produtoId).eq("loja_id", lojaId).maybeSingle();
  if (error) throw error;
  if (!linha) throw new ErroIfood("Produto não encontrado nesta loja.", 404);
  const l = linha as unknown as Linha;
  if (!l.ativo) throw new ErroIfood("Este produto foi removido do cardápio: reative antes de enviar ao iFood.", 409);

  const fonte = await resolverFonte(lojaId); // 409 claro se não há conta ou se falta escolher a fonte
  const conexao = comoConexaoId(fonte.id);
  const m = `/catalog/v2.0/merchants/${fonte.merchant_id}`;

  const { data: vinculo } = await supabase.from("produto_vinculos_externos").select("item_externo_id").eq("loja_id", lojaId).eq("integracao_id", fonte.id).eq("tipo", "item").eq("produto_id", produtoId).maybeSingle();
  let itemIdExistente = (vinculo?.item_externo_id as string | undefined) ?? undefined;
  // produto antigo só com a coluna ifood_item_id: vale quando é a única conta do iFood da loja
  if (!itemIdExistente && l.ifood_item_id && (await contasCatalogo(lojaId)).length === 1) itemIdExistente = l.ifood_item_id;

  let catalogoId: string | undefined;
  const catalogo = async () => {
    if (catalogoId) return catalogoId;
    const cats = await ifoodFetch<{ catalogId: string; context?: string[] }[]>(conexao, `${m}/catalogs`);
    const c = cats?.find((x) => x.context?.includes("DEFAULT")) ?? cats?.[0];
    if (!c) throw new ErroIfood("Nenhum catálogo encontrado no iFood.", 404);
    return (catalogoId = c.catalogId);
  };

  const io: IoPublicacao = {
    async listarCategorias() {
      const lista = await ifoodFetch<{ id: string; name: string }[]>(conexao, `${m}/catalogs/${await catalogo()}/categories`);
      return Array.isArray(lista) ? lista : [];
    },
    async criarCategoria(corpo) {
      // a documentação mostra o caminho sem catálogo; o catálogo-escopo é o que o GET validado usa: tenta um e, se o
      // iFood disser que a rota não existe, o outro (a confirmar na loja de teste e simplificar depois)
      try {
        return await ifoodPost<{ id: string }>(conexao, `${m}/catalogs/${await catalogo()}/categories`, corpo);
      } catch (e) {
        if (e instanceof ErroIfood && (e.statusOrigem === 404 || e.statusOrigem === 405)) return ifoodPost<{ id: string }>(conexao, `${m}/categories`, corpo);
        throw e;
      }
    },
    async enviarImagem(url, nome) {
      if (!urlDeImagemPermitida(url, process.env.NEXT_PUBLIC_SUPABASE_URL ?? "")) throw new ErroIfood(`A foto de "${nome}" não pode ser enviada: cadastre a foto de novo.`, 422);
      const resposta = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15_000) });
      if (!resposta.ok) throw new ErroIfood(`Não foi possível ler a foto de "${nome}".`, 422);
      const image = paraDataUri(new Uint8Array(await resposta.arrayBuffer()), nome);
      const r = await ifoodPost<{ imagePath?: string }>(conexao, `${m}/image/upload`, { image });
      if (!r?.imagePath) throw new ErroIfood(`O iFood não devolveu o endereço da foto de "${nome}".`, 502);
      return r.imagePath;
    },
    async enviarItem(corpo) {
      await ifoodPut(conexao, `${m}/items`, corpo);
    },
    async gravarVinculo(itemId, corpo) {
      const { error: erroVinculo } = await supabase
        .from("produto_vinculos_externos")
        .upsert({ loja_id: lojaId, integracao_id: fonte.id, tipo: "item", item_externo_id: itemId, produto_id: produtoId, origem: "confirmado" }, { onConflict: "integracao_id,tipo,item_externo_id" });
      if (erroVinculo) throw erroVinculo;
      // guarda os ids do iFood nos grupos e opções locais (a próxima importação reconhece o mesmo item). A ordem do corpo
      // é a mesma de paraProduto: o grupo "Tamanho" (se houver) vem primeiro, depois os grupos por `ordem`.
      const deslocamento = l.produto_tamanhos.length > 0 ? 1 : 0;
      for (const [i, g] of porOrdem(l.produto_grupos).entries()) {
        const gi = corpo.optionGroups[i + deslocamento];
        if (!gi) continue;
        const { error: e1 } = await supabase.from("produto_grupos").update({ ifood_grupo_id: gi.id }).eq("id", g.id).eq("produto_id", produtoId);
        if (e1) throw e1;
        for (const [j, o] of porOrdem(g.produto_opcoes).entries()) {
          const oid = gi.optionIds[j];
          if (!oid) continue;
          const { error: e2 } = await supabase.from("produto_opcoes").update({ ifood_opcao_id: oid }).eq("id", o.id).eq("grupo_id", g.id);
          if (e2) throw e2;
        }
      }
      if (!l.ifood_item_id && (await contasCatalogo(lojaId)).length === 1) await supabase.from("produtos").update({ ifood_item_id: itemId }).eq("id", produtoId).eq("loja_id", lojaId);
    },
  };

  return executarPublicacao({ ...paraProduto(l), canais, horarios }, itemIdExistente, io);
}
