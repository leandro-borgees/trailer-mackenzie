import { describe, expect, test } from "vitest";
import { montarRelatorio, type PedidoRelatorio } from "./relatorios";

function pedido(parcial: Partial<PedidoRelatorio>): PedidoRelatorio {
  return {
    id: "p1",
    valor_total: 50,
    criado_em: "2026-12-15T15:00:00.000Z",
    origem: "proprio",
    pagamento_metodo: "pix",
    cliente_id: null,
    itens: [{ nome: "X-Burger", quantidade: 1, preco: 50 }],
    ...parcial,
  };
}

describe("montarRelatorio — histórico importado", () => {
  test("pedido importado entra no faturamento, nos produtos e na origem própria", () => {
    const r = montarRelatorio([
      pedido({ id: "real" }),
      pedido({ id: "antigo", origem: "importado", pagamento_metodo: null, metodoLivre: "Dinheiro", valor_total: 30, itens: [{ nome: "Pizza", quantidade: 1, preco: 30 }] }),
    ]);
    expect(r.pedidos).toBe(2);
    expect(r.faturamento).toBe(80);
    expect(r.produtos.find((p) => p.nome === "Pizza")?.quantidade).toBe(1);
    const origemImportado = r.porOrigem.find((o) => o.origem === "Histórico importado");
    expect(origemImportado).toBeDefined();
    expect(origemImportado?.receita).toBe(30);
    const metodoImportado = r.porMetodo.find((m) => m.metodo === "Dinheiro");
    expect(metodoImportado?.pedidos).toBe(1);
  });

  test("importado sem forma de pagamento cai em \"Histórico importado\" no método", () => {
    const r = montarRelatorio([pedido({ origem: "importado", pagamento_metodo: null, metodoLivre: null })]);
    expect(r.porMetodo.find((m) => m.metodo === "Histórico importado")).toBeDefined();
  });
});
