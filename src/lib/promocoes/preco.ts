// Preço com desconto percentual, igual ao checkout: o banco faz round(preco * (1 - pct/100), 2) em numeric,
// que arredonda o meio centavo pra cima. Em ponto flutuante dava diferença (10,15 a 50% virava 5,07 em vez de 5,08),
// então a conta é em inteiros: preço em centavos, percentual em centésimos de ponto.

export const paraCentavos = (reais: number) => Math.round(reais * 100);

export function precoComDescontoCentavos(precoCentavos: number, percentual: number): number {
  const pct = Math.round(percentual * 100);
  return Math.floor((precoCentavos * (10000 - pct) + 5000) / 10000);
}

export function precoComDesconto(preco: number, percentual: number): number {
  return precoComDescontoCentavos(paraCentavos(preco), percentual) / 100;
}

export const PERCENTUAL_MIN = 0.01;
export const PERCENTUAL_MAX = 90;

/** O sistema só guarda desconto percentual (2 casas). Acha o percentual cujo preço no checkout fica mais perto
 * do preço desejado; quem chama mostra o preço resultante, que pode diferir em centavos do digitado. */
export function percentualParaPreco(precoCentavos: number, desejadoCentavos: number): number | null {
  if (precoCentavos <= 0 || desejadoCentavos < 0 || desejadoCentavos >= precoCentavos) return null;
  const aprox = Math.min(PERCENTUAL_MAX * 100, Math.round((1 - desejadoCentavos / precoCentavos) * 10000));
  let melhor: number | null = null;
  let erro = Infinity;
  for (let d = 0; d <= 100 && erro > 0; d++) {
    for (const c of d === 0 ? [aprox] : [aprox - d, aprox + d]) {
      if (c < PERCENTUAL_MIN * 100 || c > PERCENTUAL_MAX * 100) continue;
      const e = Math.abs(precoComDescontoCentavos(precoCentavos, c / 100) - desejadoCentavos);
      if (e < erro) {
        erro = e;
        melhor = c / 100;
      }
    }
  }
  return melhor;
}
