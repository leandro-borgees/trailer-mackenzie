import { describe, expect, it } from "vitest";
import { calcular, lucroNoPreco } from "./calculo";

const base = { ingredientes: 800, embalagem: 100, outros: 0, fixoMensal: 0, unidadesMes: 0, taxaPct: 5, margemPct: 25 };

describe("calculadora de preço", () => {
  it("taxa e margem saem do preço, não somam no custo", () => {
    const r = calcular(base);
    expect(r.precoSugerido).toBe(1286); // 900 / 0,70
    const l = lucroNoPreco(1286, r.custoUnidade, 5);
    expect(l.margemPct!).toBeGreaterThanOrEqual(25);
  });
  it("rateia o custo fixo pelas unidades do mês", () => {
    expect(calcular({ ...base, fixoMensal: 300_000, unidadesMes: 1000 })).toMatchObject({ rateio: 300, custoUnidade: 1200 });
  });
  it("sem unidades não divide por zero", () => {
    expect(calcular({ ...base, fixoMensal: 300_000 }).rateio).toBe(0);
  });
  it("taxa + margem a partir de 100% não tem preço", () => {
    expect(calcular({ ...base, taxaPct: 30, margemPct: 70 }).precoSugerido).toBeNull();
  });
  it("prejuízo aparece negativo", () => {
    expect(lucroNoPreco(800, 900, 0).lucro).toBe(-100);
  });
});
