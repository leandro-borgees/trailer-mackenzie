import { describe, expect, it } from "vitest";
import { casarFotosComProdutos, nomeDoArquivo } from "./fotos";

describe("nomeDoArquivo", () => {
  it("ignora extensão, acento, caixa e underscore no lugar de espaço", () => {
    expect(nomeDoArquivo("X-Burger.jpg")).toBe("x-burger");
    expect(nomeDoArquivo("Acai_300ml.PNG")).toBe("acai 300ml");
    expect(nomeDoArquivo("Pizza Calabresa.jpeg")).toBe("pizza calabresa");
  });
});

describe("casarFotosComProdutos", () => {
  const produtos = [
    { id: "1", nome: "Açaí 300ml" },
    { id: "2", nome: "X-Burger" },
    { id: "3", nome: "Combo" },
    { id: "4", nome: "Combo" }, // nome repetido: ambíguo
  ];

  it("casa pelo nome normalizado", () => {
    const r = casarFotosComProdutos(["acai_300ml.jpg", "x-burger.png", "suco.jpg"], produtos);
    expect(r[0]).toMatchObject({ produtoId: "1", produtoNome: "Açaí 300ml" });
    expect(r[1]).toMatchObject({ produtoId: "2", produtoNome: "X-Burger" });
    expect(r[2]).toMatchObject({ produtoId: null, produtoNome: null });
  });

  it("nome repetido entre produtos fica sem casar (ambíguo)", () => {
    const r = casarFotosComProdutos(["combo.jpg"], produtos);
    expect(r[0].produtoId).toBeNull();
  });
});
