import { describe, expect, it } from "vitest";
import { duracao, formatMoney, plural } from "./format";

describe("plural e duracao", () => {
  it("concorda e troca de unidade", () => {
    expect(plural(1, "cliente", "clientes")).toBe("1 cliente");
    expect(plural(2, "cliente", "clientes")).toBe("2 clientes");
    expect(duracao(45)).toBe("45 min");
    expect(duracao(120)).toBe("2 h");
    expect(duracao(185)).toBe("3 h 5 min");
    expect(duracao(4000)).toBe("2 dias");
  });
});

describe("formatMoney", () => {
  it("formata em reais com vírgula decimal", () => {
    expect(formatMoney(1)).toBe("R$ 1,00");
    expect(formatMoney(24.9)).toBe("R$ 24,90");
    expect(formatMoney(1234.5)).toBe("R$ 1.234,50");
    expect(formatMoney(-1234.5)).toBe("-R$ 1.234,50");
    expect(formatMoney(-0.001)).toBe("R$ 0,00");
  });

  it("trata zero", () => {
    expect(formatMoney(0)).toBe("R$ 0,00");
  });
});
