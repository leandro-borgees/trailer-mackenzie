// Calculadora de preço. Tudo em centavos. Taxa e margem são % do PREÇO, por isso vão no divisor.

export interface EntradaPreco {
  ingredientes: number;
  embalagem: number;
  outros: number;
  /** custos fixos do mês (aluguel, energia, salários); 0 = não ratear */
  fixoMensal: number;
  /** unidades vendidas por mês, para ratear o fixo */
  unidadesMes: number;
  /** % do preço que fica com o meio de pagamento ou canal */
  taxaPct: number;
  /** % do preço que se quer de lucro */
  margemPct: number;
}

export interface SaidaPreco {
  custoUnidade: number;
  rateio: number;
  /** null quando taxa + margem chegam a 100% */
  precoSugerido: number | null;
}

export function calcular(e: EntradaPreco): SaidaPreco {
  const rateio = e.fixoMensal > 0 && e.unidadesMes > 0 ? Math.round(e.fixoMensal / e.unidadesMes) : 0;
  const custoUnidade = e.ingredientes + e.embalagem + e.outros + rateio;
  const sobra = 10_000 - Math.round(e.taxaPct * 100) - Math.round(e.margemPct * 100);
  return { custoUnidade, rateio, precoSugerido: sobra > 0 ? Math.ceil((custoUnidade * 10_000) / sobra) : null };
}

/** O que sobra por unidade vendendo pelo preço dado. */
export function lucroNoPreco(preco: number, custoUnidade: number, taxaPct: number) {
  const taxa = Math.round((preco * Math.round(taxaPct * 100)) / 10_000);
  const lucro = preco - taxa - custoUnidade;
  return { taxa, lucro, margemPct: preco > 0 ? (lucro / preco) * 100 : null };
}
