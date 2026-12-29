import { describe, expect, it } from "vitest";
import { faixaPorDistancia, normalizarFaixas } from "./faixas";

describe("normalizarFaixas", () => {
  it("preserva nome da região e tempo estimado quando válidos", () => {
    const r = normalizarFaixas([{ ate_km: 2, taxa: 5, nome: "Condomínio Vale Verde", tempo_estimado_min: 55 }]);
    expect(r).toEqual([{ ate_km: 2, taxa: 5, nome: "Condomínio Vale Verde", tempo_estimado_min: 55 }]);
  });

  it("descarta nome vazio e tempo inválido, sem quebrar a faixa", () => {
    const r = normalizarFaixas([{ ate_km: 2, taxa: 5, nome: "   ", tempo_estimado_min: -5 }]);
    expect(r).toEqual([{ ate_km: 2, taxa: 5 }]);
  });
});

describe("faixaPorDistancia", () => {
  it("devolve o nome/tempo da faixa certa pela distância", () => {
    const faixas = [
      { ate_km: 2, taxa: 5, nome: "Centro" },
      { ate_km: 6, taxa: 9, tempo_estimado_min: 40 },
    ];
    expect(faixaPorDistancia(faixas, 1)?.nome).toBe("Centro");
    expect(faixaPorDistancia(faixas, 5)?.tempo_estimado_min).toBe(40);
  });
});
