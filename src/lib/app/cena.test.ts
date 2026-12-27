import { describe, expect, it } from "vitest";
import { cenaDoPedido } from "./cena";

describe("cena animada do pedido (só a partir do status real)", () => {
  const c = (status: string, entrega = false, entregaStatus: string | null = null) => cenaDoPedido({ status, entrega, entregaStatus });
  it("segue o andamento da retirada", () => {
    expect(c("aguardando_pagamento")).toBe("espera");
    expect(c("recebido")).toBe("cozinha");
    expect(c("em_preparo")).toBe("cozinha");
    expect(c("finalizado")).toBe("pronto");
    expect(c("retirado")).toBe("fim");
  });
  it("só mostra a moto depois que o pedido saiu", () => {
    expect(c("finalizado", true)).toBe("pronto");
    expect(c("finalizado", true, "a_caminho")).toBe("rua");
  });
  it("não anima pedido cancelado", () => {
    expect(c("cancelado")).toBeNull();
  });
});
