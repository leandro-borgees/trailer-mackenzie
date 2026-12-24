import { describe, expect, it } from "vitest";
import { descontoDoCupom } from "./calculo";

const cupom = { id: "c", valor: 25, minimo: 30, expira_em: "" };
const item = (preco: number, emPromocao = false, quantidade = 1) => ({ preco, emPromocao, quantidade });

describe("descontoDoCupom", () => {
  it("dá o valor do cupom", () => expect(descontoDoCupom(cupom, [item(50)], 56)).toBe(25));
  it("ignora item em promoção", () => expect(descontoDoCupom(cupom, [item(100, true), item(30)], 130)).toBe(25));
  it("respeita o mínimo sobre itens cheios", () => expect(descontoDoCupom(cupom, [item(100, true), item(29.99)], 129.99)).toBe(0));
  it("sobra pelo menos 1 real", () => expect(descontoDoCupom({ ...cupom, valor: 500 }, [item(40)], 40)).toBe(39));
});
