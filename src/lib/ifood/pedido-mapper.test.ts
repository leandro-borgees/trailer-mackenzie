import { describe, expect, it } from "vitest";
import { mapearPedidoIfood } from "./pedido-mapper";
import { acaoDoEvento } from "./status-map";

// Fixture no formato documentado do iFood — trocar por um pedido de teste real
// (Portal do Desenvolvedor > Testes > Gerar pedido) quando tivermos um.
const pedido = {
  id: "abc-123",
  displayId: "4821",
  orderType: "DELIVERY",
  orderTiming: "IMMEDIATE",
  createdAt: "2026-09-30T20:00:00Z",
  customer: { name: "Maria Silva", phone: { number: "0800 123 4567" } },
  items: [
    {
      name: "X-Burger",
      quantity: 2,
      unitPrice: 20,
      optionsPrice: 4,
      totalPrice: 48,
      observations: "sem cebola",
      options: [{ name: "Bacon", quantity: 1, unitPrice: 4, price: 4 }],
    },
  ],
  total: { subTotal: 48, deliveryFee: 6, orderAmount: 52 },
  payments: { methods: [{ method: "CASH", type: "PENDING", value: 52, cash: { changeFor: 100 } }] },
  delivery: {
    observations: "tocar o interfone",
    deliveryAddress: { formattedAddress: "Rua A, 10", neighborhood: "Centro" },
  },
};

describe("mapearPedidoIfood", () => {
  const r = mapearPedidoIfood(pedido)!;

  it("mapeia identificação, cliente e total", () => {
    expect(r.origem_pedido_id).toBe("abc-123");
    expect(r.codigo).toBe("4821");
    expect(r.nome).toBe("Maria Silva");
    expect(r.valor_total).toBe(52);
  });

  it("guarda o preço unitário já com complementos e as opções", () => {
    expect(r.itens[0]).toMatchObject({ nome: "X-Burger", quantidade: 2, preco_unitario: 24, observacoes: "sem cebola" });
    expect(r.itens[0].opcoes).toEqual([{ nome: "Bacon", quantidade: 1, preco: 4 }]);
  });

  it("descreve entrega, endereço, pagamento com troco e observações", () => {
    expect(r.dados.tipo).toBe("entrega");
    expect(r.dados.endereco).toContain("Rua A, 10");
    expect(r.dados.pagamento).toBe("Dinheiro — cobrar na entrega (troco para R$ 100,00)");
    expect(r.dados.observacoes).toBe("tocar o interfone");
    expect(r.dados.taxa_entrega).toBe(6);
  });

  it("não quebra com campos ausentes", () => {
    const minimo = mapearPedidoIfood({ id: "x" })!;
    expect(minimo.itens).toEqual([]);
    expect(minimo.nome).toBe("Cliente iFood");
    expect(mapearPedidoIfood({})).toBeNull();
  });
});

describe("acaoDoEvento", () => {
  it("mapeia os códigos conhecidos", () => {
    expect(acaoDoEvento("PLC")).toEqual({ tipo: "registrar" });
    expect(acaoDoEvento("RTP")).toEqual({ tipo: "status", status: "finalizado" });
    expect(acaoDoEvento("CAN")).toEqual({ tipo: "status", status: "cancelado" });
    expect(acaoDoEvento("XYZ")).toEqual({ tipo: "ignorar" });
  });
});
