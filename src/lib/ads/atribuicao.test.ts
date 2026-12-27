import { describe, expect, it } from "vitest";
import { anuncioDoAparelho, anuncioValido, guardarAnuncio, lerAnuncio, resumoPedidos } from "./atribuicao";

const id = "6fdc1a13-a8d3-4994-9d5b-eb8f073623c3";
const dia = 86_400_000;

describe("pedidos que vieram do anúncio", () => {
  it("aceita só identificador de anúncio bem formado", () => {
    expect(anuncioValido(id)).toBe(true);
    expect(anuncioValido("1' or 1=1")).toBe(false);
    expect(anuncioValido(undefined)).toBe(false);
  });
  it("vale por 7 dias depois do toque", () => {
    const guardado = guardarAnuncio(id, 0);
    expect(lerAnuncio(guardado, 7 * dia)).toBe(id);
    expect(lerAnuncio(guardado, 7 * dia + 1)).toBeNull();
  });
  it("ignora registro estragado", () => {
    expect(lerAnuncio(null, 0)).toBeNull();
    expect(lerAnuncio("{", 0)).toBeNull();
    expect(lerAnuncio(JSON.stringify({ id: "x", em: 0 }), 0)).toBeNull();
  });
  it("armazenamento bloqueado nunca quebra o pagamento", () => {
    const bloqueado = () => {
      throw new Error("SecurityError");
    };
    expect(anuncioDoAparelho("l", bloqueado)).toBeUndefined();
    expect(anuncioDoAparelho("l", () => guardarAnuncio(id))).toBe(id);
  });
  it("não conta como venda o que ainda não foi recebido", () => {
    expect(resumoPedidos([{ status: "em_preparo", valor_total: 30, recebimento_pendente: true }])).toEqual({ pedidos: 0, vendas: 0 });
  });
  it("conta só pedido pago e soma em centavos", () => {
    expect(
      resumoPedidos([
        { status: "retirado", valor_total: 10.1 },
        { status: "em_preparo", valor_total: "20.2" },
        { status: "aguardando_pagamento", valor_total: 99 },
        { status: "cancelado", valor_total: 99 },
      ]),
    ).toEqual({ pedidos: 2, vendas: 30.3 });
  });
});
