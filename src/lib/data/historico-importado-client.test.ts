import { describe, expect, test } from "vitest";
import { agruparHistoricoCsv, type LinhaHistoricoCsv } from "./historico-importado-client";

function linha(parcial: Partial<LinhaHistoricoCsv>): LinhaHistoricoCsv {
  return {
    numero_pedido: "",
    data: "",
    cliente_nome: "",
    produto: "",
    quantidade: "",
    preco_unitario: "",
    valor_total: "",
    forma_pagamento: "",
    canal: "",
    observacoes: "",
    ...parcial,
  };
}

describe("agruparHistoricoCsv", () => {
  test("agrupa itens do mesmo numero_pedido num só pedido", () => {
    const { pedidos, problemas } = agruparHistoricoCsv([
      linha({ numero_pedido: "1001", data: "15/11/2026", cliente_nome: "Maria", produto: "X-Burger", quantidade: "2", preco_unitario: "25,00" }),
      linha({ numero_pedido: "1001", data: "15/11/2026", cliente_nome: "Maria", produto: "Coca", quantidade: "1", preco_unitario: "6,00" }),
    ]);
    expect(problemas).toHaveLength(0);
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].itens).toHaveLength(2);
    expect(pedidos[0].valor_total).toBeCloseTo(56);
  });

  test("sem numero_pedido, agrupa por cliente + data", () => {
    const { pedidos } = agruparHistoricoCsv([
      linha({ data: "01/12/2026", cliente_nome: "João", produto: "Pizza", quantidade: "1", preco_unitario: "40" }),
      linha({ data: "01/12/2026", cliente_nome: "joão", produto: "Refri", quantidade: "1", preco_unitario: "8" }),
      linha({ data: "02/12/2026", cliente_nome: "João", produto: "Pizza", quantidade: "1", preco_unitario: "40" }),
    ]);
    expect(pedidos).toHaveLength(2);
  });

  test("usa valor_total quando falta o preço unitário", () => {
    const { pedidos, problemas } = agruparHistoricoCsv([
      linha({ numero_pedido: "5", data: "2026-12-20", cliente_nome: "Ana", quantidade: "2", valor_total: "30" }),
    ]);
    expect(problemas).toHaveLength(0);
    expect(pedidos[0].itens[0].preco_unitario).toBeCloseTo(15);
    expect(pedidos[0].valor_total).toBeCloseTo(30);
  });

  test("ignora linha sem cliente, sem data ou sem preço, reportando o motivo", () => {
    const { pedidos, problemas } = agruparHistoricoCsv([
      linha({ data: "15/11/2026", cliente_nome: "", produto: "X" }),
      linha({ data: "", cliente_nome: "Maria", produto: "X" }),
      linha({ data: "15/11/2026", cliente_nome: "Maria", produto: "X" }),
    ]);
    expect(pedidos).toHaveLength(0);
    expect(problemas).toHaveLength(3);
    expect(problemas[0]).toMatch(/sem nome de cliente/);
    expect(problemas[1]).toMatch(/data/);
    expect(problemas[2]).toMatch(/preço/);
  });
});
