import { describe, expect, it } from "vitest";
import { enderecoPendenteIfood, entregaIfoodAtiva, entregaIfoodPodeCancelar, rotuloEntregaIfood } from "./shipping-tipos";

describe("shipping-tipos", () => {
  it("rótulos em português e fallback", () => {
    expect(rotuloEntregaIfood("procurando")).toBe("Procurando entregador");
    expect(rotuloEntregaIfood("qualquer")).toBe("Entrega do iFood");
    expect(rotuloEntregaIfood(undefined)).toBe("Entrega do iFood");
  });
  it("entrega ativa bloqueia nova chamada; cancelada/falhou liberam", () => {
    expect(entregaIfoodAtiva(undefined)).toBe(false);
    expect(entregaIfoodAtiva({ estado: "procurando" })).toBe(true);
    expect(entregaIfoodAtiva({ estado: "cancelada" })).toBe(false);
    expect(entregaIfoodAtiva({ estado: "falhou" })).toBe(false);
  });
  it("só oferece cancelar antes da coleta e com id da entrega", () => {
    expect(entregaIfoodPodeCancelar({ id: "x", estado: "procurando" })).toBe(true);
    expect(entregaIfoodPodeCancelar({ id: "x", estado: "em_transito" })).toBe(false);
    expect(entregaIfoodPodeCancelar({ estado: "procurando" })).toBe(false);
  });
  it("mudança de endereço: 15 minutos para responder", () => {
    const t0 = new Date("2026-12-21T10:00:00Z").getTime();
    const d = { endereco: "pedido", enderecoPedidoEm: "2026-12-21T10:00:00Z" };
    expect(enderecoPendenteIfood(d, t0 + 5 * 60000)).toEqual({ restanteMin: 10 });
    expect(enderecoPendenteIfood(d, t0 + 16 * 60000)).toBeNull();
    expect(enderecoPendenteIfood({ endereco: "aceito", enderecoPedidoEm: d.enderecoPedidoEm }, t0)).toBeNull();
    expect(enderecoPendenteIfood(undefined, t0)).toBeNull();
  });
});
