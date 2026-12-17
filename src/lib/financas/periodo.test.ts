import { describe, expect, it } from "vitest";
import { diaNoFuso, inicioDoDiaNoFuso, intervaloDoPeriodo, somarDias } from "./periodo";
import { somarAjustes, type AjusteExtrato } from "./resumo";

const SP = "America/Sao_Paulo";
const AC = "America/Rio_Branco";

describe("período no fuso da loja", () => {
  it("início do dia muda com o fuso", () => {
    expect(inicioDoDiaNoFuso("2026-12-10", SP).toISOString()).toBe("2026-12-10T03:00:00.000Z");
    expect(inicioDoDiaNoFuso("2026-12-10", AC).toISOString()).toBe("2026-12-10T05:00:00.000Z");
    expect(inicioDoDiaNoFuso("2026-12-10", "UTC").toISOString()).toBe("2026-12-10T00:00:00.000Z");
  });
  it("pedido na borda cai no dia certo de cada loja", () => {
    const iso = "2026-12-11T02:30:00Z"; // 23h30 do dia 10 em SP, 21h30 do dia 10 no Acre, dia 11 em UTC
    expect(diaNoFuso(iso, SP)).toBe("2026-12-10");
    expect(diaNoFuso(iso, AC)).toBe("2026-12-10");
    expect(diaNoFuso(iso, "UTC")).toBe("2026-12-11");
    const { inicio, fim } = intervaloDoPeriodo("2026-12-11", "2026-12-11", AC);
    expect(new Date(iso) >= inicio && new Date(iso) < fim).toBe(false);
    const sp = intervaloDoPeriodo("2026-12-10", "2026-12-10", SP);
    expect(new Date(iso) >= sp.inicio && new Date(iso) < sp.fim).toBe(true);
  });
  it("fim do período é o início do dia seguinte (meia-noite exata fica do dia seguinte)", () => {
    const { fim } = intervaloDoPeriodo("2026-12-10", "2026-12-10", SP);
    expect(fim.toISOString()).toBe("2026-12-11T03:00:00.000Z");
    expect(somarDias("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("fuso com horário de verão: dia de virada tem 23 h", () => {
    const ini = inicioDoDiaNoFuso("2026-03-08", "America/New_York");
    const prox = inicioDoDiaNoFuso("2026-03-09", "America/New_York");
    expect((prox.getTime() - ini.getTime()) / 3600000).toBe(23);
  });
});

describe("ajustes no resumo não contam duas vezes", () => {
  const l = (id: string, tipo: AjusteExtrato["tipo"], v: number, data = "2026-12-10", extra: Partial<AjusteExtrato> = {}): AjusteExtrato => ({ id, origem: "ifood", tipo, valorCentavos: v, data, ...extra });
  it("só ajuste entra; taxa, estorno e repasse ficam de fora", () => {
    const r = somarAjustes([l("1", "ajuste", -300), l("2", "taxa", -500), l("3", "estorno", -1250), l("4", "repasse", 51000), l("5", "ajuste", 100)], "2026-12-01", "2026-12-31");
    expect(r.get("ifood|")).toEqual({ centavos: -200, linhas: 2 });
  });
  it("mesmo lançamento repetido ou desfeito não soma", () => {
    const r = somarAjustes([l("1", "ajuste", -300), l("1", "ajuste", -300), l("2", "ajuste", 999, "2026-12-10", { desfeito: true })], "2026-12-01", "2026-12-31");
    expect(r.get("ifood|")).toEqual({ centavos: -300, linhas: 1 });
  });
  it("respeita o período e separa por origem", () => {
    const r = somarAjustes([l("1", "ajuste", -300, "2026-11-30"), l("2", "ajuste", 50, "2026-12-05", { origem: "mercado_pago" }), l("3", "ajuste", 70, "2026-12-05", { origem: "banco" })], "2026-12-01", "2026-12-31");
    expect(r.has("ifood|")).toBe(false);
    expect(r.get("proprio|mercado_pago")?.centavos).toBe(50);
    expect(r.get("banco|")?.centavos).toBe(70);
  });
});
