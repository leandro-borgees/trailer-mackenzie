import { describe, expect, it } from "vitest";
import { montarManifest } from "./manifest";

const loja = { slug: "x", nome: "Lanches X" };

describe("montarManifest", () => {
  it("cliente abre o cardápio", () =>
    expect(montarManifest(loja, false)).toMatchObject({ id: "/l/x/cardapio", start_url: "/l/x/cardapio", name: "Lanches X", short_name: "Lanches X" }));
  it("painel tem nome próprio", () =>
    expect(montarManifest(loja, true)).toMatchObject({ start_url: "/l/x/gestao", name: "Lanches X (painel)", short_name: "Painel Lanches X" }));
});
