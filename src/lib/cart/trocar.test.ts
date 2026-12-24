import { describe, expect, it } from "vitest";
import { chaveDoItem, type ItemCarrinho } from "./cart-context";
import { trocarLinha } from "./trocar";

const linha = (observacoes: string, quantidade = 1) => ({ produto: { id: "p" }, tamanho: null, quantidade, observacoes, opcoes: [] }) as unknown as ItemCarrinho;

describe("trocarLinha", () => {
  it("troca no mesmo lugar", () => {
    const r = trocarLinha([linha("a"), linha("b")], chaveDoItem(linha("a")), linha("c", 3));
    expect(r.map((i) => [i.observacoes, i.quantidade])).toEqual([["c", 3], ["b", 1]]);
  });
  it("junta com a linha igual", () => {
    const r = trocarLinha([linha("a"), linha("b", 2)], chaveDoItem(linha("a")), linha("b", 1));
    expect(r.map((i) => [i.observacoes, i.quantidade])).toEqual([["b", 3]]);
  });
  it("só mudar a quantidade não duplica; linha que sumiu é adicionada", () => {
    expect(trocarLinha([linha("a")], chaveDoItem(linha("a")), linha("a", 4))[0].quantidade).toBe(4);
    expect(trocarLinha([], "x", linha("a"))).toHaveLength(1);
  });
});
