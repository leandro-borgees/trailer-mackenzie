import { describe, expect, it } from "vitest";
import { situacaoDoPedido } from "./situacao";

describe("situação do pedido", () => {
  it("acompanha retirada, entrega e pendência de estoque", () => {
    expect(situacaoDoPedido({ status: "finalizado", entrega: false }).situacao).toBe("pronto");
    expect(situacaoDoPedido({ status: "finalizado", entrega: true, entregaStatus: "a_caminho" }).situacao).toBe("entrega");
    expect(situacaoDoPedido({ status: "retirado", entrega: true }).rotulo).toBe("Entregue");
    expect(situacaoDoPedido({ status: "cancelado", entrega: false }).situacao).toBe("erro");
    expect(situacaoDoPedido({ status: "aguardando_pagamento", entrega: false, semEstoque: true }).rotulo).toBe("Pagamento recebido");
    expect(situacaoDoPedido({ status: "recebido", entrega: false }).rotulo).toBe("Em preparo");
  });
});
