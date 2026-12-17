import { describe, expect, it } from "vitest";
import { compararPorAcao, prever, somarDias, type EntradaPrevisao } from "./previsao";

const hoje = "2026-12-17"; // quinta-feira
function dias(porDia: number): Record<string, number> {
  const v: Record<string, number> = {};
  for (let i = 1; i <= 15; i++) v[somarDias(hoje, -i)] = porDia;
  return v;
}
const caso = (extra: Partial<EntradaPrevisao> = {}): EntradaPrevisao => ({
  saldo: 28,
  reservado: 0,
  minimo: null,
  prazoDias: 3,
  vendasPorDia: dias(8),
  diasSemSaldo: [],
  diasAbertos: Array(7).fill(true),
  inicioDados: "2026-01-01",
  hoje,
  canalSemVinculo: false,
  ...extra,
});

describe("prever", () => {
  it("8 por dia e saldo 28 dão 3 a 4 dias; com prazo de 3 dias, repor hoje", () => {
    const p = prever(caso());
    expect(p.cobertura).toBe("3 a 4 dias");
    expect(p.situacao).toBe("repor_hoje");
    expect(p.motivo).toBe("28 unidades disponíveis · cobertura estimada de 3 a 4 dias de operação · reposição leva 3 dias");
  });
  it("com prazo curto ainda há folga", () => {
    expect(prever(caso({ prazoDias: 1 })).situacao).toBe("repor_breve");
    expect(prever(caso({ saldo: 160, prazoDias: 1 })).situacao).toBe("ok");
  });
  it("dias fechados empurram a data de falta", () => {
    const soFimDeSemana = [true, false, false, false, false, false, true];
    const p = prever(caso({ diasAbertos: soFimDeSemana, vendasPorDia: {}, saldo: 28 }));
    expect(p.situacao).toBe("insuficiente");
    const vendas: Record<string, number> = { "2026-12-05": 8, "2026-12-06": 8, "2026-12-12": 8, "2026-12-13": 8 };
    expect(prever(caso({ diasAbertos: soFimDeSemana, vendasPorDia: vendas })).situacao).toBe("ok");
  });
  it("dia aberto com zero vendas entra na média; dia sem saldo não entra", () => {
    const v = dias(8);
    delete v[somarDias(hoje, -1)];
    expect(prever(caso({ vendasPorDia: v })).diasObservados).toBe(15);
    expect(prever(caso({ vendasPorDia: v, diasSemSaldo: [somarDias(hoje, -1)] })).diasObservados).toBe(14);
  });
  it("produto novo não transforma falta de dado em zero vendas", () => {
    const p = prever(caso({ inicioDados: somarDias(hoje, -2) }));
    expect(p.diasObservados).toBe(2);
    expect(p.situacao).toBe("insuficiente");
    expect(p.cobertura).toBe("Histórico insuficiente");
  });
  it("sinaliza histórico parcial", () => {
    expect(prever(caso({ canalSemVinculo: true })).avisos[0]).toContain("Histórico parcial");
    expect(prever(caso({ inicioDados: somarDias(hoje, -5) })).avisos[0]).toContain("só 5 dias");
  });
  it("distingue esgotado, reservado e divergência", () => {
    expect(prever(caso({ saldo: 0 })).situacao).toBe("esgotado");
    expect(prever(caso({ saldo: 2, reservado: 2 })).motivo).toContain("reservadas");
    expect(prever(caso({ saldo: -3 })).situacao).toBe("divergencia");
  });
  it("sem prazo, mostra cobertura e respeita o mínimo", () => {
    expect(prever(caso({ prazoDias: null })).situacao).toBe("ok");
    expect(prever(caso({ prazoDias: null, saldo: 8, minimo: 8 })).situacao).toBe("repor_hoje");
    expect(prever(caso({ prazoDias: null, vendasPorDia: {}, saldo: 5, minimo: 8 })).situacao).toBe("repor_hoje");
  });
  it("a entrada de mercadoria tira o alerta", () => {
    expect(prever(caso({ saldo: 28 + 120 })).situacao).toBe("ok");
  });
});

describe("compararPorAcao", () => {
  it("o que precisa de ação antes vem primeiro; sem prazo vai pro fim", () => {
    const urgente = prever(caso());
    const folgado = prever(caso({ saldo: 160 }));
    const semDado = prever(caso({ vendasPorDia: {} }));
    expect([semDado, folgado, urgente].sort(compararPorAcao).map((p) => p.situacao)).toEqual(["repor_hoje", "ok", "insuficiente"]);
  });
});
