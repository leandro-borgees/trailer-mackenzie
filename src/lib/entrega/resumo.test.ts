import { describe, expect, it } from "vitest";
import { textosDaEntrega } from "./resumo";

describe("textosDaEntrega", () => {
  it("só afirma um mínimo quando ele vale para todas as faixas", () => {
    expect(textosDaEntrega([{ ate_km: 2, taxa: 5 }, { ate_km: 5, taxa: 9, pedido_minimo: 40 }], 20).minimo).toBe("Pedido mínimo varia pela distância");
    expect(textosDaEntrega([{ ate_km: 2, taxa: 5 }], 0).minimo).toBe("Sem pedido mínimo");
  });
  it("grátis em tudo, em parte ou a partir de", () => {
    expect(textosDaEntrega([{ ate_km: 2, taxa: 0 }], 0).taxa).toBe("Entrega grátis");
    expect(textosDaEntrega([{ ate_km: 2, taxa: 0 }, { ate_km: 5, taxa: 9 }], 0).taxa).toBe("Entrega grátis em parte da área");
    expect(textosDaEntrega([{ ate_km: 2, taxa: 5 }], 0).taxa).toContain("a partir de");
  });
});
