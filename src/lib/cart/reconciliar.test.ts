import { describe, expect, it } from "vitest";
import { reconciliarCarrinho } from "./reconciliar";
import type { ItemCarrinho } from "./cart-context";
import type { Produto } from "@/lib/types";

const produto = (p: Partial<Produto> = {}) => ({ id: "p", nome: "Lanche", preco: 20, disponivel_hoje: true, tamanhos: [], grupos: [], ...p }) as unknown as Produto;
const item = (i: Partial<ItemCarrinho> = {}): ItemCarrinho => ({ produto: produto(), tamanho: null, quantidade: 2, observacoes: "", opcoes: [], ...i });
const grupo = (opcoes: unknown[], minimo = 0) => ({ id: "g", nome: "Extras", minimo, maximo: 2, opcoes }) as never;

describe("reconciliarCarrinho", () => {
  it("sem mudança não avisa", () => {
    expect(reconciliarCarrinho([item()], [produto()]).avisos).toEqual([]);
  });
  it("atualiza o preço e avisa", () => {
    const r = reconciliarCarrinho([item()], [produto({ preco: 25 })]);
    expect(r.itens[0].produto.preco).toBe(25);
    expect(r.avisos[0]).toContain("mudou");
  });
  it("tira produto removido ou esgotado", () => {
    expect(reconciliarCarrinho([item()], []).itens).toEqual([]);
    expect(reconciliarCarrinho([item()], [produto({ disponivel_hoje: false })]).itens).toEqual([]);
  });
  it("usa o preço atual do tamanho e tira tamanho que sumiu", () => {
    const i = item({ tamanho: { id: "t", nome: "G", preco: 30 } });
    expect(reconciliarCarrinho([i], [produto({ tamanhos: [{ id: "t", nome: "G", preco: 32 }] as never })]).itens[0].tamanho!.preco).toBe(32);
    expect(reconciliarCarrinho([i], [produto()]).itens).toEqual([]);
  });
  it("confere complemento indisponível e grupo que virou obrigatório", () => {
    const com = item({ opcoes: [{ id: "o", nome: "Bacon", preco: 3, quantidade: 1 }] });
    expect(reconciliarCarrinho([com], [produto({ grupos: [grupo([{ id: "o", nome: "Bacon", preco: 4, disponivel: true }])] })]).itens[0].opcoes[0].preco).toBe(4);
    expect(reconciliarCarrinho([com], [produto({ grupos: [grupo([{ id: "o", nome: "Bacon", preco: 3, disponivel: false }])] })]).itens).toEqual([]);
    expect(reconciliarCarrinho([item()], [produto({ grupos: [grupo([{ id: "o", nome: "Bacon", preco: 3, disponivel: true }], 1)] })]).itens).toEqual([]);
  });
});
