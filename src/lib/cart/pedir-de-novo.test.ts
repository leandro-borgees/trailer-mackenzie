import { describe, expect, it } from "vitest";
import { pedirDeNovo } from "./pedir-de-novo";
import type { PedidoItem, Produto } from "@/lib/types";

const opcao = (id: string, nome: string, preco: number, disponivel = true) => ({ id, grupo_id: "g", nome, preco, disponivel, ordem: 0 });
const lanche = {
  id: "p1", nome: "X", preco: 20, disponivel_hoje: true, tamanhos: [],
  grupos: [{ id: "g", produto_id: "p1", nome: "Extra", minimo: 0, maximo: 2, ordem: 0, opcoes: [opcao("o1", "Bacon", 3)] }],
} as unknown as Produto;
const antigo = (extra: Partial<PedidoItem> = {}): PedidoItem => ({
  id: "i", pedido_id: "a", produto_id: "p1", nome_produto_no_momento: "X", tamanho_nome: null, quantidade: 2,
  preco_no_momento: 23, observacoes: "sem cebola", opcoes: [{ nome: "Bacon", quantidade: 1, preco: 3 }], ...extra,
});

describe("pedirDeNovo", () => {
  it("remonta com complemento, quantidade e observação sem avisar", () => {
    const r = pedirDeNovo([antigo()], [lanche]);
    expect(r.avisos).toEqual([]);
    expect(r.itens[0]).toMatchObject({ quantidade: 2, observacoes: "sem cebola", opcoes: [{ id: "o1", preco: 3 }] });
  });
  it("avisa preço novo e usa o de agora", () => {
    const r = pedirDeNovo([antigo()], [{ ...lanche, preco: 25 }]);
    expect(r.itens).toHaveLength(1);
    expect(r.avisos[0]).toContain("agora custa");
  });
  it("deixa de fora o que saiu, esgotou ou mudou de opção", () => {
    expect(pedirDeNovo([antigo()], []).itens).toEqual([]);
    expect(pedirDeNovo([antigo()], [{ ...lanche, disponivel_hoje: false }]).itens).toEqual([]);
    expect(pedirDeNovo([antigo({ tamanho_nome: "Grande" })], [lanche]).itens).toEqual([]);
    expect(pedirDeNovo([antigo({ opcoes: [{ nome: "Cheddar", quantidade: 1, preco: 3 }] })], [lanche]).itens).toEqual([]);
  });
});
