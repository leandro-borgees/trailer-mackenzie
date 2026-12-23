import { describe, expect, it } from "vitest";
import { avisos, type Situacao } from "./avisos";

const calmo: Situacao = { dia: "2026-12-23", atrasados: 0, disputas: 0, semColeta: 0, fechadaNoHorario: false, itensEmRisco: null, pausados: [], rascunhos: 0, vendasHoje: 0, vendasOntem: 0, clientesSumidos: 0 };

describe("avisos do assistente", () => {
  it("fica quieto quando não há nada", () => expect(avisos(calmo, "/g")).toEqual([]));
  it("urgente vem antes", () => {
    const r = avisos({ ...calmo, rascunhos: 2, atrasados: 1 }, "/g");
    expect(r.map((a) => a.prioridade)).toEqual([0, 2]);
    expect(r[0].texto).toBe("1 pedido passou do tempo prometido.");
  });
  it("não alarma com base de vendas pequena", () => {
    expect(avisos({ ...calmo, vendasOntem: 50 }, "/g")).toEqual([]);
    expect(avisos({ ...calmo, vendasOntem: 500, vendasHoje: 100 }, "/g")).toHaveLength(1);
  });
  it("aviso dispensado só volta se mudar", () => {
    const [a] = avisos({ ...calmo, atrasados: 1 }, "/g");
    const [b] = avisos({ ...calmo, atrasados: 2 }, "/g");
    expect(a.id).not.toBe(b.id);
  });
});
