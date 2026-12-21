import { describe, expect, it } from "vitest";
import { corpoPrecoItem, corpoStatusItem } from "./preco-status";

describe("corpoPrecoItem", () => {
  it("preço do item com 2 casas", () => {
    expect(corpoPrecoItem("i1", 26.499)).toEqual({ itemId: "i1", price: { value: 26.5 } });
  });
  it("preço por canal vai em priceByCatalog", () => {
    expect(corpoPrecoItem("i1", 26, [{ contexto: "WHITELABEL", preco: 29 }])).toEqual({ itemId: "i1", price: { value: 26 }, priceByCatalog: [{ value: 29, catalogContext: "WHITELABEL" }] });
  });
  it("recusa preço zero, negativo ou canal com preço inválido", () => {
    expect(() => corpoPrecoItem("i1", 0)).toThrow(/maior que zero/);
    expect(() => corpoPrecoItem("i1", -3)).toThrow(/maior que zero/);
    expect(() => corpoPrecoItem("i1", 5, [{ contexto: "INDOOR", preco: 0 }])).toThrow(/Consumo no Local/);
  });
});

describe("corpoStatusItem", () => {
  it("status simples é o objeto já validado na loja de teste", () => {
    expect(corpoStatusItem("i1", false)).toEqual({ itemId: "i1", status: "UNAVAILABLE" });
    expect(corpoStatusItem("i1", true)).toEqual({ itemId: "i1", status: "AVAILABLE" });
  });
  it("status por canal vai em statusByCatalog", () => {
    expect(corpoStatusItem("i1", true, [{ contexto: "INDOOR", disponivel: false }])).toEqual({ itemId: "i1", status: "AVAILABLE", statusByCatalog: [{ status: "UNAVAILABLE", catalogContext: "INDOOR" }] });
  });
});
