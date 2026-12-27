import { describe, expect, it } from "vitest";
import { eixoDoGesto, soltouParaFechar } from "./gesto";

describe("eixoDoGesto", () => {
  it("espera o dedo andar antes de decidir", () => {
    expect(eixoDoGesto(3, 4)).toBeNull();
  });
  it("só chama de horizontal ou vertical quando um lado ganha com folga", () => {
    expect(eixoDoGesto(-20, 5)).toBe("x");
    expect(eixoDoGesto(4, 20)).toBe("y");
    expect(eixoDoGesto(12, 11)).toBe("y");
  });
});

describe("soltouParaFechar", () => {
  it("fecha quando arrasta longe", () => {
    expect(soltouParaFechar(150, 900, 400)).toBe(true);
  });
  it("fecha num puxão curto e rápido", () => {
    expect(soltouParaFechar(60, 80, 400)).toBe(true);
  });
  it("volta quando o arrasto é curto e devagar, ou quase nada", () => {
    expect(soltouParaFechar(60, 600, 400)).toBe(false);
    expect(soltouParaFechar(15, 10, 400)).toBe(false);
    expect(soltouParaFechar(-200, 100, 400)).toBe(false);
  });
});
