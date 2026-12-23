import { describe, expect, it } from "vitest";
import { donoDaChance, participantes, totalChances } from "./regras";

const pedidos = [
  { cliente_id: "a", valor_total: 30 },
  { cliente_id: "a", valor_total: 45 },
  { cliente_id: "b", valor_total: 100 },
  { cliente_id: "c", valor_total: 9 },
  { cliente_id: null, valor_total: 500 },
];
const r = { modo: "cliente" as const, pedidoMinimo: 10, valorPorChance: 25 };

describe("sorteio", () => {
  it("uma chance por cliente; ignora abaixo do mínimo e pedido sem conta", () => {
    expect(participantes(pedidos, r).map((p) => [p.clienteId, p.chances])).toEqual([["a", 1], ["b", 1]]);
  });
  it("por pedido e por valor", () => {
    expect(totalChances(participantes(pedidos, { ...r, modo: "pedido" }))).toBe(3);
    expect(participantes(pedidos, { ...r, modo: "valor" }).map((p) => p.chances)).toEqual([3, 4]);
  });
  it("cada número tem um dono", () => {
    const l = participantes(pedidos, { ...r, modo: "pedido" });
    expect([1, 2, 3].map((n) => donoDaChance(l, n)!.clienteId)).toEqual(["a", "a", "b"]);
    expect(donoDaChance(l, 4)).toBeNull();
    expect(donoDaChance(l, 0)).toBeNull();
  });
});
