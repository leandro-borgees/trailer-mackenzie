import { describe, expect, it } from "vitest";
import { moverNaLista, ordenarCategorias, ordenarProdutosDaCategoria, reindexarOrdem } from "./ordenar";

describe("moverNaLista", () => {
  it("troca com o vizinho de cima/baixo", () => {
    expect(moverNaLista(["a", "b", "c"], 1, "cima")).toEqual(["b", "a", "c"]);
    expect(moverNaLista(["a", "b", "c"], 1, "baixo")).toEqual(["a", "c", "b"]);
  });

  it("não faz nada nos extremos", () => {
    expect(moverNaLista(["a", "b"], 0, "cima")).toEqual(["a", "b"]);
    expect(moverNaLista(["a", "b"], 1, "baixo")).toEqual(["a", "b"]);
  });
});

describe("ordenarCategorias", () => {
  it("sem ordem salva, mantém a ordem recebida", () => {
    expect(ordenarCategorias(["Lanches", "Bebidas"], null)).toEqual(["Lanches", "Bebidas"]);
  });

  it("aplica a ordem salva e manda categoria nova pro fim", () => {
    expect(ordenarCategorias(["Lanches", "Bebidas", "Sobremesas"], ["Bebidas", "Lanches"])).toEqual([
      "Bebidas",
      "Lanches",
      "Sobremesas",
    ]);
  });

  it("ignora categoria salva que não existe mais nos produtos", () => {
    expect(ordenarCategorias(["Lanches"], ["Pizza", "Lanches"])).toEqual(["Lanches"]);
  });
});

describe("ordenarProdutosDaCategoria", () => {
  it("sem nenhuma ordem manual, usa mais vendido primeiro", () => {
    const produtos = [{ id: "a" }, { id: "b" }, { id: "c" }];
    const vendas = { a: 5, b: 20, c: 1 };
    expect(ordenarProdutosDaCategoria(produtos, vendas).map((p) => p.id)).toEqual(["b", "a", "c"]);
  });

  it("produto com ordem manual vem antes, na ordem salva; sem ordem fica depois, por venda", () => {
    const produtos = [
      { id: "a", ordem: 1 },
      { id: "b", ordem: null },
      { id: "c", ordem: 0 },
      { id: "d", ordem: null },
    ];
    const vendas = { b: 1, d: 99 };
    expect(ordenarProdutosDaCategoria(produtos, vendas).map((p) => p.id)).toEqual(["c", "a", "d", "b"]);
  });
});

describe("reindexarOrdem", () => {
  it("grava ordem 0..n-1 na posição atual de cada item", () => {
    expect(reindexarOrdem([{ id: "x" }, { id: "y" }, { id: "z" }])).toEqual([
      { id: "x", ordem: 0 },
      { id: "y", ordem: 1 },
      { id: "z", ordem: 2 },
    ]);
  });
});
