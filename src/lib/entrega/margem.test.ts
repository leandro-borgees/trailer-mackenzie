import { describe, expect, it } from "vitest";
import { faixaPorDistancia, normalizarFaixas } from "./faixas";
import { analisar, simular, taxaMudou, type PedidoEntregaBruto } from "./margem";

const faixas = normalizarFaixas([
  { ate_km: 2, taxa: 6 },
  { ate_km: 4, taxa: 8 },
  { ate_km: 6, taxa: 8, pedido_minimo: 45 },
]);
const pedido = (x: Partial<PedidoEntregaBruto> = {}): PedidoEntregaBruto => ({
  id: "p",
  cancelado: false,
  estorno: null,
  de_km: 4,
  ate_km: 6,
  distancia_km: 5,
  subtotal: 50,
  frete: 8,
  taxa_pagamento: 0,
  custo_entrega: 14,
  custo_itens: 46,
  ...x,
});
const linha = (p: PedidoEntregaBruto[], estimados = false, refs: { ate_km: number; custo: number }[] = []) =>
  analisar(p, faixas, refs, estimados).find((l) => l.faixa?.ate === 6)!;

describe("faixas", () => {
  it("preserva o mínimo por faixa e respeita os limites", () => {
    expect(faixas[2].pedido_minimo).toBe(45);
    expect(faixas[0].pedido_minimo).toBeUndefined();
    expect(faixaPorDistancia(faixas, 4)).toMatchObject({ de_km: 2, ate_km: 4 });
    expect(faixaPorDistancia(faixas, 4.01)).toMatchObject({ de_km: 4, ate_km: 6 });
    expect(faixaPorDistancia(faixas, 6.01)).toBeNull();
  });
  it("descarta mínimo inválido", () => {
    expect(normalizarFaixas([{ ate_km: 2, taxa: 1, pedido_minimo: -5 }])[0].pedido_minimo).toBeUndefined();
    expect(normalizarFaixas([{ ate_km: 2, taxa: 1, pedido_minimo: 0 }])[0].pedido_minimo).toBe(0);
  });
});

describe("análise", () => {
  it("frete 8 e custo 14 dão 6 de subsídio e contribuição -2", () => {
    expect(linha([pedido()])).toMatchObject({ subsidioMedio: 600, excedenteMedio: 0, contribuicaoMedia: -200 });
  });
  it("frete acima do custo é excedente, não subsídio", () => {
    expect(linha([pedido({ frete: 18 })])).toMatchObject({ subsidioMedio: 0, excedenteMedio: 400 });
  });
  it("sem custo de entrega fica pendente", () => {
    expect(linha([pedido({ custo_entrega: null })])).toMatchObject({ custoPendente: 1, contribuicaoMedia: null, custoMedio: null, semContribuicao: 1 });
  });
  it("custo zero é válido", () => {
    expect(linha([pedido({ custo_entrega: 0 })])).toMatchObject({ custosReais: 1, custoMedio: 0, contribuicaoMedia: 1200 });
  });
  it("custo de referência só entra em resultado estimado", () => {
    const p = [pedido({ custo_entrega: null })];
    const refs = [{ ate_km: 6, custo: 14 }];
    expect(linha(p, false, refs)).toMatchObject({ custosEstimados: 1, contribuicaoMedia: null, estimado: false });
    expect(linha(p, true, refs)).toMatchObject({ contribuicaoMedia: -200, estimado: true });
  });
  it("sem taxa de pagamento a contribuição é estimada", () => {
    expect(linha([pedido({ taxa_pagamento: null })]).contribuicaoMedia).toBeNull();
    expect(linha([pedido({ taxa_pagamento: null })], true)).toMatchObject({ contribuicaoMedia: -200, estimado: true });
  });
  it("sem custo dos itens não há contribuição, mas há subsídio", () => {
    expect(linha([pedido({ custo_itens: null })], true)).toMatchObject({ contribuicaoMedia: null, subsidioMedio: 600 });
  });
  it("cancelado fica fora das médias e aparece à parte", () => {
    expect(linha([pedido(), pedido({ cancelado: true, estorno: "feito", custo_entrega: 99 })])).toMatchObject({ pedidos: 1, cancelados: 1, estornosFeitos: 1, custoMedio: 1400 });
  });
  it("usa a faixa da venda mesmo que a configuração tenha mudado", () => {
    const antiga = analisar([pedido({ de_km: 3, ate_km: 5 })], faixas, [], false).find((l) => l.faixa?.ate === 5)!;
    expect(antiga).toMatchObject({ pedidos: 1, atual: false, reagrupados: 0 });
  });
  it("só com distância reagrupa e identifica; sem nada fica sem faixa", () => {
    expect(linha([pedido({ de_km: null, ate_km: null })]).reagrupados).toBe(1);
    const sem = analisar([pedido({ de_km: null, ate_km: null, distancia_km: null })], faixas, [], false).find((l) => !l.faixa)!;
    expect(sem.pedidos).toBe(1);
  });
});

describe("simulação", () => {
  it("frete 11 leva -2 para 1 com os demais custos fixos", () => {
    expect(simular([pedido()], faixas, [], 6, 11, 0, false)).toMatchObject({ atualMedia: -200, cenarioMedia: 100 });
  });
  it("taxa de pagamento conhecida acompanha o total", () => {
    // 58 -> 61 com taxa 0,58 vira 0,61
    expect(simular([pedido({ taxa_pagamento: 0.58 })], faixas, [], 6, 11, 0, false)).toMatchObject({ atualMedia: -258, cenarioMedia: 39 });
  });
  it("mínimo 45: igual passa, um centavo abaixo não, e o excluído sai da amostra", () => {
    const s = simular([pedido({ subtotal: 45 }), pedido({ subtotal: 44.99 }), pedido({ subtotal: 60, custo_entrega: null })], faixas, [], 6, 11, 45, false);
    expect(s).toMatchObject({ pedidos: 3, passam: 2, abaixo: 1, amostra: 1, elegiveisSemDados: 1, excluidosComDados: 1 });
  });
  it("cancelado não entra", () => {
    expect(simular([pedido({ cancelado: true })], faixas, [], 6, 11, 0, false).pedidos).toBe(0);
  });
});

describe("taxa vista pelo cliente", () => {
  it("compara em centavos", () => {
    expect(taxaMudou(8, 8)).toBe(false);
    expect(taxaMudou(8, 11)).toBe(true);
    expect(taxaMudou(0.1 + 0.2, 0.3)).toBe(false);
    expect(taxaMudou(undefined, 11)).toBe(false);
  });
});
