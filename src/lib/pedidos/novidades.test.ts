import { describe, expect, it } from "vitest";
import { novidades, type Etapa } from "./quadro";

const mapa = (o: Record<string, Etapa | null>) => new Map(Object.entries(o));

describe("novidades", () => {
  it("marca só o que chegou ou mudou de etapa", () => {
    const r = novidades(mapa({ a: "preparo", b: "preparo" }), mapa({ a: "preparo", b: "pronto", c: "novos", d: null }));
    expect([...r]).toEqual([["b", "mudou"], ["c", "chegou"]]);
  });
  it("leitura igual não marca nada", () => {
    expect(novidades(mapa({ a: "preparo" }), mapa({ a: "preparo" })).size).toBe(0);
  });
});
