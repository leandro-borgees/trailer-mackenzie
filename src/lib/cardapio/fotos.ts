// Importação de fotos em lote (Gestão > Cardápio): casa o nome do arquivo com o nome do produto,
// pra não precisar subir foto um a um (item "Fotos dos produtos" do relatório BigDim->TeiFood,
// 29/12/2026). Ignora extensão, acento, maiúscula/minúscula e hífen/underscore no lugar de espaço.
function normalizar(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function nomeDoArquivo(nomeArquivo: string): string {
  // só underscore vira espaço: hífen fica (faz parte de nomes como "X-Burger")
  const semExtensao = nomeArquivo.replace(/\.[^./]+$/, "");
  return normalizar(semExtensao.replace(/_+/g, " "));
}

export interface CasamentoFoto {
  arquivo: string;
  produtoId: string | null;
  produtoNome: string | null;
}

/** Um arquivo por nome de produto (nome exatamente igual, normalizado); sem bate-volta de
 * ambiguidade — dois produtos com o mesmo nome normalizado ficam ambos sem foto automática. */
export function casarFotosComProdutos(arquivos: string[], produtos: { id: string; nome: string }[]): CasamentoFoto[] {
  const contagem = new Map<string, number>();
  for (const p of produtos) {
    const chave = normalizar(p.nome);
    contagem.set(chave, (contagem.get(chave) ?? 0) + 1);
  }
  const porNome = new Map(produtos.map((p) => [normalizar(p.nome), p]));

  return arquivos.map((arquivo) => {
    const chave = nomeDoArquivo(arquivo);
    const ambiguo = (contagem.get(chave) ?? 0) > 1;
    const p = ambiguo ? undefined : porNome.get(chave);
    return { arquivo, produtoId: p?.id ?? null, produtoNome: p?.nome ?? null };
  });
}
