import { describe, expect, it } from "vitest";
import { empate, faltando, unitario, usaEstimativa, type CustosItem } from "./contribuicao";
import { percentualParaPreco, precoComDesconto, precoComDescontoCentavos } from "./preco";

const custos = (insumos: number): CustosItem => ({
  insumos: { valor: insumos, origem: "estimativa" },
  embalagem: null,
  outros: null,
  taxa: { modo: "incluida" },
});
const u = (preco: number, insumos = 20) => unitario(preco * 100, custos(insumos))!;

describe("critérios de aceite", () => {
  it("32 e 28 com custo 20 dão 12 e 8 por unidade", () => {
    expect(u(32).contribuicao).toBe(1200);
    expect(u(28).contribuicao).toBe(800);
  });
  it("referência de 100 unidades empata em 150 (+50%)", () => {
    expect(empate(u(32), u(28), 100)).toEqual({ tipo: "ok", unidades: 150, aumento: 50 });
  });
  it("130 unidades na oferta: R$ 1.040, R$ 160 abaixo", () => {
    expect(130 * u(28).contribuicao).toBe(104000);
    expect(130 * u(28).contribuicao - 100 * u(32).contribuicao).toBe(-16000);
  });
  it("28 sobre 32 é exatamente 12,5%", () => {
    expect(percentualParaPreco(3200, 2800)).toBe(12.5);
  });
});

describe("casos de borda", () => {
  it("contribuição promocional zero ou negativa não recupera", () => {
    expect(empate(u(32), u(20), 100).tipo).toBe("nao_recupera");
    expect(empate(u(32), u(15), 100).tipo).toBe("nao_recupera");
  });
  it("referência com contribuição zero ou negativa tem resposta própria", () => {
    expect(empate(u(32, 32), u(28, 32), 100).tipo).toBe("referencia_nao_positiva");
    expect(empate(u(32, 40), u(28, 40), 100).tipo).toBe("referencia_nao_positiva");
  });
  it.each([null, 0, -5, 1.5, NaN])("volume de referência inválido: %s", (v) => {
    expect(empate(u(32), u(28), v).tipo).toBe("sem_referencia");
  });
  it("arredonda a quantidade de empate pra cima", () => {
    expect(empate(u(32), u(27), 100)).toMatchObject({ unidades: 172 }); // 1200/7 = 171,43
  });
  it("custo ausente não vira zero", () => {
    const c: CustosItem = { insumos: null, embalagem: { valor: 1, origem: "cadastrado" }, outros: null, taxa: { modo: "incluida" } };
    expect(unitario(3200, c)).toBeNull();
    expect(faltando(c)).toEqual(["insumos"]);
  });
  it("taxa não informada também não vira zero", () => {
    expect(unitario(3200, { ...custos(20), taxa: null })).toBeNull();
  });
  it("taxa percentual incide sobre o preço de cada cenário", () => {
    const c: CustosItem = { ...custos(20), taxa: { modo: "percentual", valor: 5, origem: "estimativa" } };
    expect(unitario(3200, c)!.taxa).toBe(160);
    expect(unitario(2800, c)!.taxa).toBe(140);
  });
  it("identifica estimativas", () => {
    expect(usaEstimativa(custos(20))).toBe(true);
    expect(usaEstimativa({ ...custos(20), insumos: { valor: 20, origem: "cadastrado" } })).toBe(false);
  });
});

describe("preço igual ao do checkout", () => {
  it("meio centavo sobe, como o round() do Postgres", () => {
    expect(precoComDesconto(10.15, 50)).toBe(5.08);
    expect(precoComDescontoCentavos(1, 50)).toBe(1);
    expect(precoComDesconto(19.9, 15)).toBe(16.92);
  });
  it("preço desejado impossível devolve o mais próximo ou nada", () => {
    expect(percentualParaPreco(3200, 3200)).toBeNull();
    expect(percentualParaPreco(3200, 100)).toBe(90);
  });
});
