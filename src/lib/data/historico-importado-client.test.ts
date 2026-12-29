import { describe, expect, test } from "vitest";
import { agruparHistoricoCsv, type LinhaHistoricoCsv } from "./historico-importado-client";

function linha(parcial: Partial<LinhaHistoricoCsv>): LinhaHistoricoCsv {
  return {
    numero_pedido: "",
    data: "",
    cliente_nome: "",
    cliente_celular: "",
    produto: "",
    quantidade: "",
    preco_unitario: "",
    valor_total: "",
    forma_pagamento: "",
    canal: "",
    status: "",
    endereco_entrega: "",
    frete: "",
    desconto: "",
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

  test("status cancelado marca o pedido como cancelado, mesmo vindo só numa das linhas", () => {
    const { pedidos } = agruparHistoricoCsv([
      linha({ numero_pedido: "9", data: "15/11/2026", cliente_nome: "Ana", produto: "X", quantidade: "1", preco_unitario: "10", status: "Cancelado" }),
    ]);
    expect(pedidos[0].cancelado).toBe(true);

    const { pedidos: concluidos } = agruparHistoricoCsv([
      linha({ numero_pedido: "10", data: "15/11/2026", cliente_nome: "Ana", produto: "X", quantidade: "1", preco_unitario: "10", status: "" }),
    ]);
    expect(concluidos[0].cancelado).toBe(false);
  });

  test("guarda celular e endereço de entrega do cliente, pra vincular e exibir", () => {
    const { pedidos } = agruparHistoricoCsv([
      linha({ numero_pedido: "11", data: "15/11/2026", cliente_nome: "Ana", cliente_celular: "11999998888", produto: "X", quantidade: "1", preco_unitario: "10", endereco_entrega: "Rua A, 10" }),
    ]);
    expect(pedidos[0].cliente_celular).toBe("11999998888");
    expect(pedidos[0].endereco_entrega).toBe("Rua A, 10");
  });

  test("frete soma e desconto subtrai do valor_total do pedido, só 1 vez por pedido", () => {
    const { pedidos } = agruparHistoricoCsv([
      linha({ numero_pedido: "12", data: "15/11/2026", cliente_nome: "Ana", produto: "X", quantidade: "1", preco_unitario: "50", frete: "8,00", desconto: "5,00" }),
      linha({ numero_pedido: "12", data: "15/11/2026", cliente_nome: "Ana", produto: "Y", quantidade: "1", preco_unitario: "10", frete: "8,00", desconto: "5,00" }),
    ]);
    expect(pedidos[0].frete).toBeCloseTo(8);
    expect(pedidos[0].desconto).toBeCloseTo(5);
    // itens: 50 + 10 = 60; + frete 8 - desconto 5 = 63 (frete/desconto não dobram por vir em cada linha)
    expect(pedidos[0].valor_total).toBeCloseTo(63);
  });

  test("sem frete/desconto no arquivo, os dois ficam zero", () => {
    const { pedidos } = agruparHistoricoCsv([linha({ numero_pedido: "13", data: "15/11/2026", cliente_nome: "Ana", produto: "X", quantidade: "1", preco_unitario: "10" })]);
    expect(pedidos[0].frete).toBe(0);
    expect(pedidos[0].desconto).toBe(0);
    expect(pedidos[0].valor_total).toBeCloseTo(10);
  });

  // Bug relatado: "25.90" (ponto decimal, formato comum de exportação de outro sistema) estava
  // sendo lido como 2590 (ponto tratado sempre como milhar), inflando o faturamento 100x.
  test("preço com ponto decimal (25.90) é lido como 25,90, não como 2590", () => {
    const { pedidos } = agruparHistoricoCsv([
      linha({ numero_pedido: "14", data: "15/11/2026", cliente_nome: "Ana", produto: "X", quantidade: "1", preco_unitario: "25.90" }),
    ]);
    expect(pedidos[0].valor_total).toBeCloseTo(25.9);
  });

  test("preço com vírgula decimal (25,90) continua certo", () => {
    const { pedidos } = agruparHistoricoCsv([
      linha({ numero_pedido: "15", data: "15/11/2026", cliente_nome: "Ana", produto: "X", quantidade: "1", preco_unitario: "25,90" }),
    ]);
    expect(pedidos[0].valor_total).toBeCloseTo(25.9);
  });

  test("valor com milhar e vírgula decimal (2.590,00) continua certo", () => {
    const { pedidos } = agruparHistoricoCsv([
      linha({ numero_pedido: "16", data: "15/11/2026", cliente_nome: "Ana", produto: "X", quantidade: "1", preco_unitario: "2.590,00" }),
    ]);
    expect(pedidos[0].valor_total).toBeCloseTo(2590);
  });

  test("frete/desconto também respeitam o ponto decimal (bug valia pra eles também)", () => {
    const { pedidos } = agruparHistoricoCsv([
      linha({ numero_pedido: "17", data: "15/11/2026", cliente_nome: "Ana", produto: "X", quantidade: "1", preco_unitario: "50", frete: "8.50", desconto: "5.25" }),
    ]);
    expect(pedidos[0].frete).toBeCloseTo(8.5);
    expect(pedidos[0].desconto).toBeCloseTo(5.25);
    expect(pedidos[0].valor_total).toBeCloseTo(53.25);
  });
});
