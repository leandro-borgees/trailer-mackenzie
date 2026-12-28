import { describe, expect, it } from "vitest";
import { arquivoDaLoja } from "./midia";

describe("mídia do anúncio", () => {
  const url = (resto: string) => `https://s.co/storage/v1/object/public/${resto}`;
  it("aceita só o que é da própria loja", () => {
    expect(arquivoDaLoja(url("anuncios-midia/l1/a.mp4"), "l1", "https://s.co")).toBe(true);
    expect(arquivoDaLoja(url("anuncios-midia/l2/a.mp4"), "l1", "https://s.co")).toBe(false);
    expect(arquivoDaLoja(url("anuncios-midia/l1/../l2/a.mp4"), "l1", "https://s.co")).toBe(false);
    expect(arquivoDaLoja("https://outro.co/storage/v1/object/public/anuncios-midia/l1/a.mp4", "l1", "https://s.co")).toBe(false);
  });
});
