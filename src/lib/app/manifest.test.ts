import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import raiz from "../../../public/manifest.json";
import versao from "./icones-versao.json";
import { montarManifest } from "./manifest";

const loja = { slug: "x", nome: "Lanches X" };
const hash = (arquivo: string) => createHash("sha1").update(readFileSync(arquivo)).digest("hex").slice(0, 8);

describe("montarManifest", () => {
  it("o app se chama TeiFood e abre o cardápio da loja", () =>
    expect(montarManifest(loja, false)).toMatchObject({ id: "/l/x/cardapio", start_url: "/l/x/cardapio", name: "TeiFood", short_name: "TeiFood" }));
  it("o painel também se chama TeiFood e abre a gestão", () =>
    expect(montarManifest(loja, true)).toMatchObject({ id: "/l/x/gestao", start_url: "/l/x/gestao", name: "TeiFood", short_name: "TeiFood" }));
});

describe("ícones acompanham o logo", () => {
  it("mudou o logo: rode `node scripts/gerar-icones.mjs`", () => expect(versao.logo).toBe(hash("public/marca/marca.webp")));
  it("o endereço do ícone muda junto, senão o celular guarda o antigo", () => {
    expect(versao.icones).toBe(hash("public/icons/icon-512.png"));
    for (const icone of [...raiz.icons, ...montarManifest(loja, false).icons]) expect(icone.src).toContain(`?v=${versao.icones}`);
  });
});
