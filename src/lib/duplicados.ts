const chave = (s: string) => s.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");

/** Há nomes iguais na lista (ignora caixa e espaços)? Com `nome`, só conta a repetição dele. */
export function nomeRepetido(nomes: string[], nome?: string): boolean {
  const chaves = nomes.map(chave).filter(Boolean);
  if (nome === undefined) return new Set(chaves).size !== chaves.length;
  return chaves.filter((c) => c === chave(nome)).length > 1;
}

/** Cliente já cadastrado com o mesmo nome ou o mesmo celular. */
export function clienteRepetido<T extends { nome: string; celular?: string | null }>(lista: T[], nome: string, celular: string): T | undefined {
  const digitos = celular.replace(/\D/g, "");
  return lista.find((c) => chave(c.nome) === chave(nome) || (!!digitos && (c.celular ?? "").replace(/\D/g, "") === digitos));
}
