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
  customer: { name: "Maria Silva", phone: { number: "0800 123 4567", localizer: "72758460" } },
  items: [
    {
      name: "X-Burger",
      quantity: 2,
      unitPrice: 20,
      optionsPrice: 4,
      totalPrice: 48,
      observations: "sem cebola",
      options: [
        { name: "Bacon", quantity: 1, unitPrice: 4, price: 4, customizations: [{ name: "Crocante", quantity: 1, price: 0 }] },
      ],
    },
  ],
  total: { subTotal: 48, deliveryFee: 6, additionalFees: 1, orderAmount: 55 },
  payments: {
    methods: [
      { method: "CASH", type: "OFFLINE", prepaid: false, value: 30, cash: { changeFor: 100 } },
      { method: "CREDIT", type: "ONLINE", prepaid: true, value: 22, card: { brand: "Visa" } },
    ],
  },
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
    expect(r.valor_total).toBe(55);
    expect(r.celular).toBe("0800 123 4567 (ID 72758460)");
  });

  it("guarda o preço unitário já com complementos e as opções", () => {
    expect(r.itens[0]).toMatchObject({ nome: "X-Burger", quantidade: 2, preco_unitario: 24, observacoes: "sem cebola" });
    expect(r.itens[0].opcoes).toEqual([
      { nome: "Bacon", quantidade: 1, preco: 4 },
      { nome: "- Crocante", quantidade: 1, preco: 0 },
    ]);
  });

  it("descreve entrega, endereço, pagamento com troco e observações", () => {
    expect(r.dados.tipo).toBe("entrega");
    expect(r.dados.endereco).toContain("Rua A, 10");
    expect(r.dados.pagamento).toBe("Dinheiro — cobrar na entrega (troco para R$ 100,00) + Crédito Visa — pago no iFood");
    expect(r.dados.observacoes).toBe("tocar o interfone");
    expect(r.dados.taxa_entrega).toBe(6);
    expect(r.dados.taxa_servico).toBe(1);
  });

  it("guarda o id do cliente na plataforma, se vier", () => {
    expect(mapearPedidoIfood({ id: "x", customer: { id: "c-1", name: "Ana" } })!.dados.cliente_externo_id).toBe("c-1");
    expect(mapearPedidoIfood({ id: "x" })!.dados.cliente_externo_id).toBeNull();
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
