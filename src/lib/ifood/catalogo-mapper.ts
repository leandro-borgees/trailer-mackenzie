// Converte o catálogo v2 do iFood (categorias com itens, grupos de opções e
// opções) em produtos do Trailler com complementos. Puro e tolerante: campo
// ausente vira valor neutro. Formato conferido contra a loja de teste do iFood.

type Json = Record<string, unknown>;

const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): Json[] => (Array.isArray(v) ? v.map(obj) : []);
const txt = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);
const dinheiro = (v: unknown): number => Math.round(num(obj(v).value) * 100) / 100;

// CDN de imagens do iFood (mesmo prefixo das imagens que vêm nos pedidos).
// ⚠️ imagePath veio vazio na loja de teste — conferir com um cardápio real.
const CDN_IMAGENS = "https://static-images.ifood.com.br/image/upload/t_high/pratos/";

export interface OpcaoImportada {
  ifood_opcao_id: string;
  nome: string;
  preco: number;
  disponivel: boolean;
  ordem: number;
}

export interface GrupoImportado {
  ifood_grupo_id: string;
  nome: string;
  minimo: number;
  maximo: number;
  ordem: number;
  opcoes: OpcaoImportada[];
}

export interface ProdutoImportado {
  ifood_item_id: string;
  nome: string;
  descricao: string | null;
  categoria: string;
  preco: number;
  imagem_url: string | null;
  disponivel: boolean;
  grupos: GrupoImportado[];
}

export interface CatalogoMapeado {
  produtos: ProdutoImportado[];
  avisos: string[];
}

function urlDaImagem(caminho: string | null): string | null {
  if (!caminho) return null;
  return /^https?:\/\//.test(caminho) ? caminho : `${CDN_IMAGENS}${caminho.replace(/^\/+/, "")}`;
}

function mapearGrupo(g: Json, indice: number): GrupoImportado | null {
  const id = txt(g.id);
  const nome = txt(g.name);
  if (!id || !nome) return null;

  const opcoes = arr(g.options)
    .map<OpcaoImportada | null>((o, i) => {
      const oid = txt(o.id);
      const onome = txt(o.name);
      if (!oid || !onome) return null;
      return {
        ifood_opcao_id: oid,
        nome: onome,
        preco: dinheiro(o.price),
        disponivel: txt(o.status) !== "UNAVAILABLE",
        ordem: Number.isFinite(num(o.index)) && o.index !== undefined ? num(o.index) : i,
      };
    })
    .filter((o): o is OpcaoImportada => !!o);

  // o banco exige maximo >= 1 e maximo >= minimo
  const maximo = Math.max(1, Math.round(num(g.max)) || 1);
  const minimo = Math.min(Math.max(0, Math.round(num(g.min))), maximo);
  return { ifood_grupo_id: id, nome, minimo, maximo, ordem: indice, opcoes };
}

export function mapearCatalogoIfood(categorias: unknown): CatalogoMapeado {
  const produtos: ProdutoImportado[] = [];
  const avisos: string[] = [];
  const vistos = new Set<string>();

  for (const categoria of arr(categorias)) {
    const nomeCategoria = txt(categoria.name) ?? "Sem categoria";
    const template = txt(categoria.template) ?? "DEFAULT";
    const itens = arr(categoria.items);

    // pizza tem estrutura própria (tamanho, massa, borda, sabor): não suportada ainda.
    if (template !== "DEFAULT") {
      if (itens.length > 0) avisos.push(`Categoria "${nomeCategoria}" (${template}) não é suportada ainda: ${itens.length} item(ns) ignorado(s).`);
      continue;
    }

    for (const item of itens) {
      const id = txt(item.id);
      const nome = txt(item.name);
      if (!id || !nome || vistos.has(id)) continue;
      vistos.add(id);

      const preco = dinheiro(item.price);
      if (preco <= 0) avisos.push(`"${nome}" está com preço zerado no iFood.`);

      produtos.push({
        ifood_item_id: id,
        nome,
        descricao: txt(item.description),
        categoria: nomeCategoria,
        preco,
        imagem_url: urlDaImagem(txt(item.imagePath)),
        disponivel: txt(item.status) !== "UNAVAILABLE",
        grupos: arr(item.optionGroups)
          .map(mapearGrupo)
          .filter((g): g is GrupoImportado => !!g)
          .map((g, i) => ({ ...g, ordem: i })),
      });
    }
  }

  return { produtos, avisos };
}
