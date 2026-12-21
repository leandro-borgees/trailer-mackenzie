import { describe, expect, it } from "vitest";
import { efeitoDoEvento } from "./shipping-eventos";

describe("efeitoDoEvento", () => {
  it("em trânsito e concluída movem o pedido (estado definido)", () => {
    expect(efeitoDoEvento({ tipo: "em_transito" }, null).estado).toBe("em_transito");
    expect(efeitoDoEvento({ tipo: "concluida" }, null).estado).toBe("concluida");
  });
  it("código de entrega só junta o código, sem trocar o estado", () => {
    expect(efeitoDoEvento({ tipo: "codigo_entrega", codigo: "1234" }, null)).toEqual({ estado: null, dados: { codigo: "1234" } });
    expect(efeitoDoEvento({ tipo: "codigo_entrega", codigo: null }, null)).toEqual({ estado: null, dados: {} });
  });
  it("entrega cancelada e cancelamento confirmado liberam chamar outro entregador", () => {
    expect(efeitoDoEvento({ tipo: "cancelada" }, null).estado).toBe("cancelada");
    expect(efeitoDoEvento({ tipo: "cancelamento_confirmado" }, null).estado).toBe("cancelada");
  });
  it("mudança de endereço pedida guarda o instante (chave da resposta); as demais só o andamento", () => {
    expect(efeitoDoEvento({ tipo: "endereco", etapa: "pedido" }, "2026-12-21T10:00:00Z")).toEqual({ estado: null, dados: { endereco: "pedido", enderecoPedidoEm: "2026-12-21T10:00:00Z" } });
    expect(efeitoDoEvento({ tipo: "endereco", etapa: "aceito" }, null)).toEqual({ estado: null, dados: { endereco: "aceito" } });
  });
});
