import { describe, expect, it } from "vitest";
import { novosParaImprimir } from "./auto";

describe("impressão automática", () => {
  it("não reimprime a fila ao abrir a tela", () => expect(novosParaImprimir(["a"], [], true, true)).toEqual({ imprimir: [], vistos: ["a"] }));
  it("imprime só o pedido novo, uma vez", () => {
    const um = novosParaImprimir(["a", "b"], ["a"], false, true);
    expect(um.imprimir).toEqual(["b"]);
    expect(novosParaImprimir(["a", "b"], um.vistos, false, true).imprimir).toEqual([]);
  });
  it("o corte não esquece quem segue na fila", () => expect(novosParaImprimir(["a"], ["a", "x", "y"], false, true, 1)).toEqual({ imprimir: [], vistos: ["y", "a"] }));
  it("desligado só marca", () => expect(novosParaImprimir(["b"], [], false, false)).toEqual({ imprimir: [], vistos: ["b"] }));
});
