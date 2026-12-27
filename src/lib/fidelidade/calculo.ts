/** Mesma regra das funções cupom_aplicar e cupom_codigo_aplicar no banco (em centavos): só um cupom, nunca zera o pedido.
 * `codigo` presente = cupom digitado; `percentual` = `valor` é a porcentagem; `tipo` = frete grátis ou brinde. */
export type Cupom = { id: string; valor: number; minimo: number; expira_em: string; codigo?: string; percentual?: boolean; tipo?: "frete" | "brinde" | "cashback"; produtoId?: string; produto?: string };
export type LinhaCupom = { preco: number; emPromocao: boolean; quantidade: number; produtoId?: string; precoBrinde?: number };

export function descontoDoCupom(cupom: Cupom, itens: LinhaCupom[], totalComTaxa: number, taxa = 0): number {
  const c = (v: number) => Math.round(v * 100);
  const soma = (l: LinhaCupom[]) => l.reduce((s, i) => s + c(i.preco) * i.quantidade, 0);
  const cheios = itens.filter((i) => !i.emPromocao);
  // frete grátis não mexe no preço dos produtos: o mínimo conta também o que está em promoção
  const base = soma(cupom.tipo === "frete" || cupom.tipo === "cashback" ? itens : cheios);
  if (base < c(cupom.minimo)) return 0;
  let desconto: number;
  if (cupom.tipo === "frete") desconto = c(taxa);
  else if (cupom.tipo === "brinde") {
    const precos = cheios.filter((i) => i.produtoId === cupom.produtoId).map((i) => c(i.precoBrinde ?? i.preco));
    desconto = precos.length ? Math.min(...precos) : 0;
  } else desconto = Math.min(cupom.percentual ? Math.round((base * cupom.valor) / 100) : c(cupom.valor), base);
  return Math.max(0, Math.min(desconto, c(totalComTaxa) - 100)) / 100;
}

/** Como o cupom é anunciado. */
export function textoDoCupom(c: { tipo?: string; percentual?: boolean; valor: number; produto?: string }, dinheiro: (v: number) => string): string {
  if (c.tipo === "frete") return "Frete grátis";
  if (c.tipo === "brinde") return `${c.produto ?? "Item"} grátis`;
  return `${c.percentual ? `${c.valor}%` : dinheiro(c.valor)} de desconto`;
}
