import { describe, expect, it } from "vitest";
import { lerCanais, lerHorarios } from "./canais-entrada";

describe("lerCanais", () => {
  it("ausente vira lista vazia; formato errado vira null", () => {
    expect(lerCanais(undefined)).toEqual([]);
    expect(lerCanais("x")).toBeNull();
    expect(lerCanais([{ contexto: "OUTRO", preco: 1 }])).toBeNull();
    expect(lerCanais([{ contexto: "INDOOR", preco: "1" }])).toBeNull();
    expect(lerCanais([{ contexto: "INDOOR", disponivel: "sim" }])).toBeNull();
    expect(lerCanais([null])).toBeNull();
  });
  it("aceita preço e/ou status e descarta canal sem nada", () => {
    expect(lerCanais([{ contexto: "WHITELABEL", preco: 12.5 }, { contexto: "INDOOR", disponivel: false }, { contexto: "DEFAULT" }])).toEqual([
      { contexto: "WHITELABEL", preco: 12.5, disponivel: undefined },
      { contexto: "INDOOR", preco: undefined, disponivel: false },
    ]);
  });
});

describe("lerHorarios", () => {
  it("ausente = vazio; formato errado = null", () => {
    expect(lerHorarios(undefined)).toEqual([]);
    expect(lerHorarios("x")).toBeNull();
    expect(lerHorarios([{ dias: ["funday"], inicio: "10:00", fim: "11:00" }])).toBeNull();
    expect(lerHorarios([{ dias: [], inicio: "10:00", fim: "11:00" }])).toEqual([{ dias: [], inicio: "10:00", fim: "11:00" }]);
    expect(lerHorarios([{ dias: ["monday"], inicio: 10, fim: "11:00" }])).toBeNull();
  });
  it("aceita dias válidos e sem repetir", () => {
    expect(lerHorarios([{ dias: ["monday", "monday", "friday"], inicio: "10:00", fim: "14:30" }])).toEqual([{ dias: ["monday", "friday"], inicio: "10:00", fim: "14:30" }]);
  });
});
