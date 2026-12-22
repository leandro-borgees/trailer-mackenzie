import { describe, expect, it } from "vitest";
import { aplicarEfeito, classificarEventoPlataforma, podeSolicitarNaPlataforma, type PedidoParaPlataforma } from "./shipping-plataforma-regras";
import { plataformaAtiva, plataformaPodeCancelar, rotuloPlataformaIfood } from "./shipping-tipos";

const base: PedidoParaPlataforma = { origem: "ifood", status: "em_preparo", entrega_status: null, origem_pedido_id: "abc", origem_dados: { tipo: "entrega", entregue_por: "MERCHANT" }, entrega_dados: null };

describe("podeSolicitarNaPlataforma", () => {
  it("aceita pedido do iFood com entrega da loja, em andamento e sem saída", () => {
    expect(podeSolicitarNaPlataforma(base)).toBeNull();
    expect(podeSolicitarNaPlataforma({ ...base, status: "finalizado" })).toBeNull();
  });
  it("recusa o que não é do iFood, retirada, entrega do iFood, já saiu ou encerrado", () => {
    expect(podeSolicitarNaPlataforma({ ...base, origem: "proprio" })).not.toBeNull();
    expect(podeSolicitarNaPlataforma({ ...base, origem_dados: { tipo: "retirada" } })).not.toBeNull();
    expect(podeSolicitarNaPlataforma({ ...base, origem_dados: { tipo: "entrega", entregue_por: "IFOOD" } })).not.toBeNull();
    expect(podeSolicitarNaPlataforma({ ...base, entrega_status: "a_caminho" })).not.toBeNull();
    expect(podeSolicitarNaPlataforma({ ...base, status: "retirado" })).not.toBeNull();
    expect(podeSolicitarNaPlataforma({ ...base, origem_pedido_id: null })).not.toBeNull();
  });
  it("recusa pedir de novo com solicitação ativa ou já cancelada (o iFood só aceita um pedido por pedido) e libera depois de falha", () => {
    expect(podeSolicitarNaPlataforma({ ...base, entrega_dados: { ifood_plataforma: { estado: "solicitada" } } })).not.toBeNull();
    expect(podeSolicitarNaPlataforma({ ...base, entrega_dados: { ifood_plataforma: { estado: "falhou" } } })).toBeNull();
    expect(podeSolicitarNaPlataforma({ ...base, entrega_dados: { ifood_plataforma: { estado: "cancelada" } } })).not.toBeNull();
  });
});

describe("classificarEventoPlataforma", () => {
  it("traduz os eventos do pedido de entregador", () => {
    expect(classificarEventoPlataforma({ fullCode: "REQUEST_DRIVER_SUCCESS" })?.estado).toBe("solicitada");
    expect(classificarEventoPlataforma({ fullCode: "REQUEST_DRIVER_FAILED" })?.estado).toBe("falhou");
    expect(classificarEventoPlataforma({ code: "ASSIGN_DRIVER" })?.estado).toBe("motorista_atribuido");
    expect(classificarEventoPlataforma({ fullCode: "DELIVERY_CANCELLATION_REQUEST_ACCEPTED" })?.estado).toBe("cancelada");
    expect(classificarEventoPlataforma({ fullCode: "DELIVERY_CANCELLATION_REQUEST_REJECTED" })?.estado).toBe("cancelamento_recusado");
    expect(classificarEventoPlataforma({ fullCode: "DELIVERY_DROP_CODE_REQUESTED", metadata: { CODE: 1234 } })).toEqual({ estado: null, dados: { codigo: "1234" } });
  });
  it("deixa passar os eventos do pedido comum (cancelamento do pedido, confirmado, pronto)", () => {
    for (const c of ["CANCELLED", "CANCELLATION_REQUESTED", "CONFIRMED", "READY_TO_PICKUP", "DISPATCHED", "PLACED"]) expect(classificarEventoPlataforma({ fullCode: c })).toBeNull();
  });
});

describe("aplicarEfeito", () => {
  const t = "2026-12-22T12:00:00Z";
  it("avança o andamento e junta o código", () => {
    expect(aplicarEfeito({ estado: "solicitada" }, { estado: "motorista_atribuido", dados: {} }, t).estado).toBe("motorista_atribuido");
    expect(aplicarEfeito({ estado: "motorista_atribuido" }, { estado: null, dados: { codigo: "9" } }, t)).toMatchObject({ estado: "motorista_atribuido", codigo: "9", atualizado_em: t });
  });
  it("nunca volta: SUCCESS atrasado não desfaz o entregador atribuído, e concluída é final", () => {
    expect(aplicarEfeito({ estado: "motorista_atribuido" }, { estado: "solicitada", dados: {} }, t).estado).toBe("motorista_atribuido");
    expect(aplicarEfeito({ estado: "concluida" }, { estado: "cancelada", dados: {} }, t).estado).toBe("concluida");
  });
  it("falha ou cancelamento reabrem a possibilidade de pedir de novo", () => {
    expect(aplicarEfeito({ estado: "solicitada" }, { estado: "falhou", dados: { erro: "x" } }, t)).toMatchObject({ estado: "falhou", erro: "x" });
    expect(aplicarEfeito({ estado: "falhou" }, { estado: "solicitada", dados: {} }, t).estado).toBe("solicitada");
  });
});

describe("rótulos e estados da plataforma", () => {
  it("rotula, bloqueia e permite cancelar só no estado certo", () => {
    expect(rotuloPlataformaIfood("solicitada")).toBe("Procurando entregador");
    expect(rotuloPlataformaIfood(undefined)).toBe("Entrega do iFood");
    expect(plataformaAtiva({ estado: "falhou" })).toBe(false);
    expect(plataformaAtiva({ estado: "cancelando" })).toBe(true);
    expect(plataformaPodeCancelar({ estado: "solicitada" })).toBe(true);
    expect(plataformaPodeCancelar({ estado: "motorista_atribuido" })).toBe(false);
  });
});
