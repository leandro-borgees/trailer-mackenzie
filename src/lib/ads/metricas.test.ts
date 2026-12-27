import { describe, expect, it } from "vitest";
import { indices, montarMetricas } from "./metricas";

const entrada = {
  dias: ["2026-12-01", "2026-12-02"],
  anuncios: ["a", "b"],
  meta: [
    { anuncio: "a", dia: "2026-12-01", spend: "10.10", impressions: "1000", inline_link_clicks: "20" },
    { anuncio: "a", dia: "2026-12-02", spend: "20.20", impressions: "500" },
    { anuncio: "b", dia: "2026-12-02", spend: "5", impressions: "100", inline_link_clicks: "5" },
    { anuncio: "a", dia: "2026-11-30", spend: "99" },
  ],
  pedidos: [
    { anuncio: "a", dia: "2026-12-02", status: "retirado", valor_total: 40.4 },
    { anuncio: "a", dia: "2026-12-02", status: "cancelado", valor_total: 99 },
    { anuncio: "b", dia: "2026-12-01", status: "em_preparo", valor_total: "30", recebimento_pendente: true },
    { anuncio: "apagado", dia: "2026-12-01", status: "retirado", valor_total: 99 },
  ],
};

describe("métricas dos anúncios", () => {
  it("monta um ponto por dia do período, mesmo sem movimento", () => {
    const m = montarMetricas({ ...entrada, meta: [], pedidos: [] });
    expect(m.serie.map((p) => p.dia)).toEqual(entrada.dias);
    expect(m.total).toEqual({ gasto: 0, exibicoes: 0, cliques: 0, pedidos: 0, vendas: 0 });
  });
  it("soma em centavos por dia, por anúncio e no total, só dentro do período", () => {
    const m = montarMetricas(entrada);
    expect(m.serie[0]).toEqual({ dia: "2026-12-01", gasto: 10.1, exibicoes: 1000, cliques: 20, pedidos: 0, vendas: 0 });
    expect(m.serie[1]).toEqual({ dia: "2026-12-02", gasto: 25.2, exibicoes: 600, cliques: 5, pedidos: 1, vendas: 40.4 });
    expect(m.porAnuncio.a).toEqual({ gasto: 30.3, exibicoes: 1500, cliques: 20, pedidos: 1, vendas: 40.4 });
    expect(m.porAnuncio.b.pedidos).toBe(0);
    expect(m.total).toEqual({ gasto: 35.3, exibicoes: 1600, cliques: 25, pedidos: 1, vendas: 40.4 });
  });
  it("sem gasto não diz que o pedido saiu de graça", () => {
    expect(indices({ gasto: 0, exibicoes: 0, cliques: 0, pedidos: 1, vendas: 45 }).porPedido).toBeNull();
  });
  it("calcula os índices e não divide por zero", () => {
    expect(indices({ gasto: 50, exibicoes: 2000, cliques: 100, pedidos: 4, vendas: 300 })).toEqual({ ctr: 0.05, cpc: 0.5, porPedido: 12.5, retorno: 6 });
    expect(indices({ gasto: 0, exibicoes: 0, cliques: 0, pedidos: 0, vendas: 0 })).toEqual({ ctr: null, cpc: null, porPedido: null, retorno: null });
  });
});
