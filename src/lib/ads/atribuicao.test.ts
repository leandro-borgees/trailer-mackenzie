import { describe, expect, it } from "vitest";
import { anuncioDoAparelho, anuncioValido, guardarAnuncio, lerAnuncio, pedidoVale } from "./atribuicao";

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
  it("só é venda o pedido pago e já recebido", () => {
    expect(pedidoVale({ status: "retirado" })).toBe(true);
    expect(pedidoVale({ status: "em_preparo" })).toBe(true);
    expect(pedidoVale({ status: "aguardando_pagamento" })).toBe(false);
    expect(pedidoVale({ status: "cancelado" })).toBe(false);
    expect(pedidoVale({ status: "em_preparo", recebimento_pendente: true })).toBe(false);
  });
});
