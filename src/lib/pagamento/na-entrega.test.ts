import { describe, expect, it } from "vitest";
import { ehFormaNaEntrega, FORMAS_NA_ENTREGA, mensagemNaEntrega, textoCobrar, totalComDescontoNaEntrega } from "./na-entrega";

const reais = (v: number) => `R$${v.toFixed(2)}`;

describe("pagar na entrega", () => {
  it("reconhece só as formas da lista", () => {
    expect(FORMAS_NA_ENTREGA).toHaveLength(9);
    expect(ehFormaNaEntrega("vr_alelo")).toBe(true);
    expect(ehFormaNaEntrega("pix_entrega")).toBe(true);
    expect(ehFormaNaEntrega("pix")).toBe(false);
  });
  it("diz quanto cobrar e quanto levar de troco", () => {
    expect(textoCobrar(47.5, "dinheiro", "100.00", reais)).toBe("COBRAR R$47.50 · Dinheiro · troco para R$100.00 (levar R$52.50)");
    expect(textoCobrar(47.5, "va_pluxee", null, reais)).toBe("COBRAR R$47.50 · VA Pluxee");
  });
  it("traduz o erro do banco e deixa passar o que já é frase", () => {
    expect(mensagemNaEntrega("pedido_em_aberto")).toContain("em aberto");
    expect(mensagemNaEntrega("Não há estoque suficiente para este pedido.")).toBe("Não há estoque suficiente para este pedido.");
  });

  it("aplica o desconto da forma escolhida; sem desconto configurado, não muda o total", () => {
    expect(totalComDescontoNaEntrega(100, "pix_entrega", { pix_entrega: 2 })).toBe(98);
    expect(totalComDescontoNaEntrega(100, "dinheiro", { pix_entrega: 2 })).toBe(100);
    expect(totalComDescontoNaEntrega(100, null, { pix_entrega: 2 })).toBe(100);
    expect(totalComDescontoNaEntrega(47.5, "pix_entrega", { pix_entrega: 2 })).toBe(46.55);
  });
});
