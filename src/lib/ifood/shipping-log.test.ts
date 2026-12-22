import { describe, expect, it } from "vitest";
import { resumirOperacoes } from "./shipping-log";

describe("resumirOperacoes", () => {
  it("agrupa por operação com taxa de erro e latência", () => {
    const r = resumirOperacoes([
      { operacao: "cotar", ok: true, duracao_ms: 100 },
      { operacao: "cotar", ok: true, duracao_ms: 300 },
      { operacao: "cotar", ok: false, duracao_ms: 900 },
      { operacao: "cancelar", ok: true, duracao_ms: 500 },
    ]);
    const cotar = r.find((x) => x.operacao === "cotar")!;
    expect(cotar).toMatchObject({ total: 3, ok: 2, falhas: 1, medianaMs: 300, p95Ms: 900 });
    expect(cotar.taxaErro).toBeCloseTo(1 / 3);
    expect(r.find((x) => x.operacao === "cancelar")).toMatchObject({ total: 1, taxaErro: 0, p95Ms: 500 });
  });
  it("sem dados devolve lista vazia", () => {
    expect(resumirOperacoes([])).toEqual([]);
  });
});
