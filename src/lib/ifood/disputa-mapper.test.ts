import { describe, expect, it } from "vitest";
import { mapearDisputa, mapearFechamento } from "./disputa-mapper";

const hsd = {
  id: "ev1",
  code: "HSD",
  fullCode: "HANDSHAKE_DISPUTE",
  orderId: "ord-1",
  metadata: {
    disputeId: "d-1",
    action: "CANCELLATION",
    handshakeType: "PLATFORM",
    message: "Pedido demorou",
    expiresAt: "2026-09-30T17:00:00.000Z",
    timeoutAction: "ACCEPT_CASE",
    alternatives: [{ id: "a1", type: "REFUND" }],
  },
};

describe("mapearDisputa", () => {
  it("mapeia o evento HSD", () => {
    expect(mapearDisputa(hsd)).toEqual({
      disputa_id: "d-1",
      pedido_origem_id: "ord-1",
      acao: "CANCELLATION",
      tipo: "PLATFORM",
      mensagem: "Pedido demorou",
      expira_em: "2026-09-30T17:00:00.000Z",
      acao_timeout: "ACCEPT_CASE",
      alternativas: [{ id: "a1", type: "REFUND" }],
      itens: null,
    });
  });

  it("extrai os itens do cancelamento parcial (metadata.metadata.item/garnishItems)", () => {
    const parcial = mapearDisputa({
      ...hsd,
      metadata: {
        ...hsd.metadata,
        action: "PARTIAL_CANCELLATION",
        metadata: {
          item: [{ id: "item-1", quantity: 2, reason: "Veio errado" }],
          garnishItems: [{ id: "opt-1", quantity: 1 }],
        },
      },
    });
    expect(parcial?.itens).toEqual([
      { id: "item-1", quantidade: 2, motivo: "Veio errado", nivel: "item" },
      { id: "opt-1", quantidade: 1, motivo: null, nivel: "complemento" },
    ]);
  });

  it("aceita expiresAt em epoch (segundos ou milissegundos)", () => {
    const ms = mapearDisputa({ ...hsd, metadata: { ...hsd.metadata, expiresAt: Date.parse("2026-09-30T17:00:00Z") } });
    const s = mapearDisputa({ ...hsd, metadata: { ...hsd.metadata, expiresAt: Date.parse("2026-09-30T17:00:00Z") / 1000 } });
    expect(ms?.expira_em).toBe("2026-09-30T17:00:00.000Z");
    expect(s?.expira_em).toBe("2026-09-30T17:00:00.000Z");
  });

  it("devolve null sem disputeId ou orderId", () => {
    expect(mapearDisputa({ orderId: "x", metadata: {} })).toBeNull();
    expect(mapearDisputa({ metadata: { disputeId: "d" } })).toBeNull();
    expect(mapearDisputa(null)).toBeNull();
  });
});

describe("mapearFechamento", () => {
  it("traduz o desfecho do HSS", () => {
    expect(mapearFechamento({ metadata: { disputeId: "d-1", status: "ACCEPTED" } })).toEqual({ disputa_id: "d-1", status: "aceita" });
    expect(mapearFechamento({ metadata: { disputeId: "d-1", status: "REJECTED" } })?.status).toBe("recusada");
    expect(mapearFechamento({ metadata: { disputeId: "d-1", status: "EXPIRED" } })?.status).toBe("expirada");
    expect(mapearFechamento({ metadata: { disputeId: "d-1" } })?.status).toBe("encerrada");
    expect(mapearFechamento({ metadata: {} })).toBeNull();
  });
});
