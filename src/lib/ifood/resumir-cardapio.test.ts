import { describe, expect, it } from "vitest";
import { resumirCardapio } from "./resumir-cardapio";

describe("resumirCardapio", () => {
  it("resume catálogos, categorias e itens", () => {
    const r = resumirCardapio(
      [{ catalogId: "c1", context: ["DEFAULT"], status: "AVAILABLE" }],
      [{ id: "k1", name: "Lanches", status: "AVAILABLE", items: [{ id: "i1", name: "X-Burger", price: { value: 25 }, status: "UNAVAILABLE" }] }],
    );
    expect(r.catalogos).toEqual([{ id: "c1", contextos: ["DEFAULT"], status: "AVAILABLE" }]);
    expect(r.categorias[0].itens).toEqual([{ id: "i1", nome: "X-Burger", preco: 25, status: "UNAVAILABLE", horarios: [] }]);
  });
  it("resume o horário de venda (shifts)", () => {
    const r = resumirCardapio([], [{ id: "k", name: "L", items: [{ id: "i", name: "X", price: { value: 1 }, shifts: [{ startTime: "18:00:00", endTime: "23:00:00", monday: true, friday: true }] }] }]);
    expect(r.categorias[0].itens[0].horarios).toEqual(["18:00-23:00 mon,fri"]);
  });
  it("tolera resposta vazia ou torta", () => {
    expect(resumirCardapio(null, undefined)).toEqual({ catalogos: [], categorias: [] });
    expect(resumirCardapio([{ nome: "sem id" }], [{ id: "k" }, { id: "k2", name: "ok", items: [{ id: "x" }] }]).categorias).toEqual([{ id: "k2", nome: "ok", status: null, itens: [] }]);
  });
});
