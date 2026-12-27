import { describe, expect, it } from "vitest";
import { eventoDoClique, gaValido } from "./analytics";

describe("analytics da landing", () => {
  it("diz no nome do evento onde foi o clique", () => {
    expect(eventoDoClique({ cta: "barra", secao: "fim" })).toBe("whatsapp_barra");
    expect(eventoDoClique({ secao: "duvidas" })).toBe("clique_duvidas");
    expect(eventoDoClique({})).toBe("clique_pagina");
  });
  it("só aceita ID de medição do GA4", () => {
    expect(gaValido("")).toBe(false);
    expect(gaValido("UA-123-1")).toBe(false);
    expect(gaValido("G-ABC123DEF4")).toBe(true);
  });
});
