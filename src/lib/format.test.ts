import { describe, expect, it } from "vitest";
import { formatMoney } from "./format";

describe("formatMoney", () => {
  it("formata em reais com vírgula decimal", () => {
    expect(formatMoney(1)).toBe("R$ 1,00");
    expect(formatMoney(24.9)).toBe("R$ 24,90");
    expect(formatMoney(1234.5)).toBe("R$ 1234,50");
  });

  it("trata zero", () => {
    expect(formatMoney(0)).toBe("R$ 0,00");
  });
});
