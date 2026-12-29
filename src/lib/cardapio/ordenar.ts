// Reordenação manual de categorias e produtos (relatório TeiFood x BigDim, 29/12/2026, item 4).
// Botões "mover pra cima/baixo" em vez de arrastar: mais simples, funciona em qualquer
// aparelho (celular inclusive) e sem biblioteca de drag-and-drop nova.

export type Direcao = "cima" | "baixo";

/** Troca um item de posição com o vizinho; nos extremos não faz nada. Usado tanto pra
 * categorias (lista de nomes) quanto, depois de reindexarOrdem, pra produtos/grupos. */
export function moverNaLista<T>(lista: T[], indice: number, direcao: Direcao): T[] {
  const alvo = direcao === "cima" ? indice - 1 : indice + 1;
  if (indice < 0 || indice >= lista.length || alvo < 0 || alvo >= lista.length) return lista;
  const nova = [...lista];
  [nova[indice], nova[alvo]] = [nova[alvo], nova[indice]];
  return nova;
}

/** Ordem das categorias: as que o lojista já reordenou (ordemSalva) primeiro, na ordem
 * salva; as que ainda não apareceram lá entram no fim, na ordem em que já vinham
 * (padrão atual: categorias fixas + criação). Categoria salva que sumiu dos produtos é ignorada. */
export function ordenarCategorias(nomes: string[], ordemSalva: string[] | null | undefined): string[] {
  if (!ordemSalva || ordemSalva.length === 0) return nomes;
  const presentes = new Set(nomes);
  const salvasValidas = ordemSalva.filter((c) => presentes.has(c));
  const semOrdem = nomes.filter((c) => !salvasValidas.includes(c));
  return [...salvasValidas, ...semOrdem];
}

/** Produto com `ordem` definida (não-nula) é manual; os demais, padrão (mais vendido
 * primeiro), sempre depois dos manuais. Assim que o lojista mexe em um produto da
 * categoria, reindexarOrdem grava `ordem` em TODOS os produtos dela, então a categoria
 * inteira passa a ser manual a partir daí. */
export function ordenarProdutosDaCategoria<T extends { id: string; ordem?: number | null }>(
  produtos: T[],
  vendasPorProduto: Record<string, number>,
): T[] {
  const manuais = produtos.filter((p) => p.ordem != null).sort((a, b) => (a.ordem as number) - (b.ordem as number));
  const padrao = produtos
    .filter((p) => p.ordem == null)
    .sort((a, b) => (vendasPorProduto[b.id] ?? 0) - (vendasPorProduto[a.id] ?? 0));
  return [...manuais, ...padrao];
}

/** Depois de mover um produto na lista (já ordenada) de uma categoria, grava `ordem`
 * 0..n-1 em todos os produtos dela, pra posição ficar fixa dali em diante. */
export function reindexarOrdem<T extends { id: string }>(lista: T[]): { id: string; ordem: number }[] {
  return lista.map((p, i) => ({ id: p.id, ordem: i }));
}
