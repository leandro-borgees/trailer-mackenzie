import { describe, expect, it } from "vitest";
import { curvaAbc, itensAPreparar, tempos } from "./visoes";
import type { PedidoItem } from "@/lib/types";

const item = (nome: string, quantidade: number, extra: Partial<PedidoItem> = {}) =>
  ({ id: nome, pedido_id: "p", produto_id: null, nome_produto_no_momento: nome, tamanho_nome: null, quantidade, preco_no_momento: 1, observacoes: null, ...extra }) as PedidoItem;

describe("operação", () => {
  it("não inventa tempo quando falta horário", () => {
    const t = tempos([["2026-01-01T10:00:00Z", "2026-01-01T10:10:00Z"], ["2026-01-01T10:00:00Z", null]]);
    expect(t).toEqual({ mediana: 10, p90: 10, amostra: 1, total: 2 });
    expect(tempos([]).mediana).toBeNull();
  });
  it("soma iguais e separa variações", () => {
    const r = itensAPreparar([
      { id: "a", itens: [item("X", 1), item("X", 2, { observacoes: "sem cebola" })] },
      { id: "b", itens: [item("X", 3)] },
    ]);
    expect(r.map((i) => [i.quantidade, i.pedidos.length])).toEqual([[4, 2], [2, 1]]);
  });
  it("classifica a curva ABC pela receita acumulada", () => {
    const r = curvaAbc([{ nome: "c", quantidade: 1, receita: 5 }, { nome: "a", quantidade: 1, receita: 80 }, { nome: "b", quantidade: 1, receita: 15 }]);
    expect(r.map((l) => l.classe)).toEqual(["A", "B", "C"]);
    expect(curvaAbc([])).toEqual([]);
  });
});
