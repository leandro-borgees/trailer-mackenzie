import { describe, expect, it } from "vitest";
import { lerCanais } from "./canais-entrada";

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
