import type { Produto } from "@/lib/types";
import { capacidade, custoDaFicha, linhasDoTamanho, type CustoFicha } from "./calculo";
import type { DadosInsumos } from "./tipos";

/** Resposta da RPC `insumos_indisponiveis`. */
export interface Indisponiveis {
  produtos: string[];
  tamanhos: string[];
  opcoes: string[];
}

/** Visão do cliente: produto sem ingrediente fica indisponível, tamanho some, adicional fica indisponível. */
export function aplicarIndisponiveis(produtos: Produto[], fora: Indisponiveis): Produto[] {
  return produtos.map((p) => {
    const tamanhos = p.tamanhos.filter((t) => !fora.tamanhos.includes(t.id));
    return {
      ...p,
      disponivel_hoje: p.disponivel_hoje && !fora.produtos.includes(p.id),
      // se todos faltam o produto inteiro já está indisponível; mantém os tamanhos pra tela ter preço
      tamanhos: tamanhos.length > 0 ? tamanhos : p.tamanhos,
      grupos: p.grupos?.map((g) => ({ ...g, opcoes: g.opcoes.map((o) => (fora.opcoes.includes(o.id) ? { ...o, disponivel: false } : o)) })),
    };
  });
}

/** Produtos com consumo pela ficha que não têm ingrediente para nenhuma unidade, em nenhum tamanho. */
export function semIngredienteParaVender(dados: DadosInsumos): Set<string> {
  const porId = new Map(dados.ingredientes.map((i) => [i.id, i]));
  const fora = new Set<string>();
  for (const p of dados.produtos) {
    if (p.modo !== "ficha") continue;
    const partes = p.tamanhos.length > 0 ? p.tamanhos.map((t) => t.id as string | null) : [null];
    if (partes.every((t) => capacidade(linhasDoTamanho(p.linhas, t), porId)?.unidades === 0)) fora.add(p.id);
  }
  return fora;
}

/** Custo dos ingredientes por nome de tamanho ("" = produto sem tamanhos), pro simulador de Promoções. */
export function custosDaFichaPorTamanho(dados: DadosInsumos, produtoId: string): Record<string, CustoFicha> {
  const p = dados.produtos.find((x) => x.id === produtoId);
  if (!p) return {};
  const porId = new Map(dados.ingredientes.map((i) => [i.id, i]));
  const partes = p.tamanhos.length > 0 ? p.tamanhos.map((t) => ({ chave: t.nome, id: t.id as string | null })) : [{ chave: "", id: null }];
  const saida: Record<string, CustoFicha> = {};
  for (const t of partes) {
    const linhas = linhasDoTamanho(p.linhas, t.id);
    if (linhas.length > 0) saida[t.chave] = custoDaFicha(linhas, porId);
  }
  return saida;
}
