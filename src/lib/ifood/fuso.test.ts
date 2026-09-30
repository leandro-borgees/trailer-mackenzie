import { describe, expect, it } from "vitest";
import { fusoDoEstado, horaLocalSemFuso } from "./fuso";

describe("fusoDoEstado", () => {
  it("usa o fuso próprio dos estados fora de Brasília e Brasília no resto", () => {
    expect(fusoDoEstado("AC")).toBe("America/Rio_Branco");
    expect(fusoDoEstado("am")).toBe("America/Manaus");
    expect(fusoDoEstado("SP")).toBe("America/Sao_Paulo");
    expect(fusoDoEstado(null)).toBe("America/Sao_Paulo");
  });
});

describe("horaLocalSemFuso", () => {
  const instante = new Date("2026-09-30T17:12:36Z");
  it("escreve a hora local sem indicador de fuso", () => {
    expect(horaLocalSemFuso(instante, "America/Sao_Paulo")).toBe("2026-09-30T14:12:36");
    expect(horaLocalSemFuso(instante, "America/Rio_Branco")).toBe("2026-09-30T12:12:36");
  });
  it("vira o dia corretamente", () => {
    expect(horaLocalSemFuso(new Date("2026-10-01T01:30:00Z"), "America/Sao_Paulo")).toBe("2026-09-30T22:30:00");
  });
});
