import { describe, expect, it } from "vitest";
import { faltamPara } from "./progresso";

describe("faltamPara", () => {
  it("conta o que falta e nunca mostra zero", () => {
    expect(faltamPara(5, 0)).toBe(5);
    expect(faltamPara(5, 3)).toBe(2);
    // regra diminuiu depois: o cupom sai na próxima retirada
    expect(faltamPara(3, 4)).toBe(1);
  });
});
