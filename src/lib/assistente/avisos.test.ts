import { describe, expect, it } from "vitest";
import { avisos, type Situacao } from "./avisos";

const calmo: Situacao = { dia: "2026-12-23", atrasados: [], disputas: [], semColeta: [], fechadaNoHorario: false, itensEmRisco: null, pausados: [], rascunhos: [], vendasHoje: 0, vendasOntem: 0, clientesSumidos: 0 };

describe("avisos do assistente", () => {
  it("fica quieto quando não há nada", () => expect(avisos(calmo, "/g")).toEqual([]));
  it("urgente vem antes", () => {
    const r = avisos({ ...calmo, rascunhos: ["p1", "p2"], atrasados: ["a"] }, "/g");
    expect(r.map((a) => a.prioridade)).toEqual([0, 2]);
    expect(r[0].texto).toBe("1 pedido passou do tempo prometido.");
  });
  it("não alarma com base de vendas pequena", () => {
    expect(avisos({ ...calmo, vendasOntem: 50 }, "/g")).toEqual([]);
    expect(avisos({ ...calmo, vendasOntem: 500, vendasHoje: 100 }, "/g")).toHaveLength(1);
  });
  it("outro pedido atrasado é novidade; sobrar um dos antigos não é", () => {
    const chaves = (ids: string[]) => avisos({ ...calmo, atrasados: ids }, "/g")[0].chaves;
    const dispensadas = chaves(["a", "b"]);
    expect(chaves(["a"]).every((c) => dispensadas.includes(c))).toBe(true);
    expect(chaves(["c"]).every((c) => dispensadas.includes(c))).toBe(false);
  });
});
