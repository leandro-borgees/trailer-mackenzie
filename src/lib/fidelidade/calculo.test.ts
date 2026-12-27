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

describe("cupom com código percentual", () => {
  const cupom = { id: "c", codigo: "PCT", percentual: true, valor: 15, minimo: 0, expira_em: "2099-01-01" };
  it("conta em centavos só os itens a preço cheio, como no banco", () => {
    const itens = [{ preco: 33.33, emPromocao: false, quantidade: 1 }, { preco: 30, emPromocao: true, quantidade: 2 }];
    expect(descontoDoCupom(cupom, itens, 93.33)).toBe(5);
  });
});

describe("frete grátis e brinde", () => {
  const base = { id: "c", expira_em: "2099-01-01", valor: 0, minimo: 30 };
  const linhas = [
    { produtoId: "a", preco: 40, emPromocao: true, quantidade: 1 },
    { produtoId: "b", preco: 12, emPromocao: false, quantidade: 2 },
  ];
  it("frete grátis abate só a taxa, e o mínimo conta todos os itens", () => {
    expect(descontoDoCupom({ ...base, tipo: "frete" }, linhas, 72, 8)).toBe(8);
    expect(descontoDoCupom({ ...base, tipo: "frete" }, linhas, 64, 0)).toBe(0);
    expect(descontoDoCupom({ ...base, tipo: "frete", minimo: 100 }, linhas, 72, 8)).toBe(0);
  });
  it("brinde abate uma unidade do produto, se ele estiver no carrinho a preço cheio", () => {
    expect(descontoDoCupom({ ...base, tipo: "brinde", produtoId: "b", minimo: 20 }, linhas, 64, 0)).toBe(12);
    expect(descontoDoCupom({ ...base, tipo: "brinde", produtoId: "x", minimo: 0 }, linhas, 64, 0)).toBe(0);
    expect(descontoDoCupom({ ...base, tipo: "brinde", produtoId: "a", minimo: 0 }, linhas, 64, 0)).toBe(0);
  });
});

describe("cashback", () => {
  it("abate o saldo de qualquer produto, nunca do frete, e nunca zera o pedido", () => {
    const saldo = { id: "cashback", tipo: "cashback" as const, valor: 50, minimo: 0, expira_em: "2099-01-01" };
    const promo = [{ preco: 30, emPromocao: true, quantidade: 1 }];
    expect(descontoDoCupom(saldo, promo, 38, 8)).toBe(30);
    expect(descontoDoCupom(saldo, promo, 30, 0)).toBe(29);
  });
});

describe("brinde não leva adicional de graça", () => {
  const brinde = { id: "c", tipo: "brinde" as const, produtoId: "a", valor: 0, minimo: 0, expira_em: "2099-01-01" };
  it("abate só o preço do brinde, não o que veio junto", () => {
    expect(descontoDoCupom(brinde, [{ produtoId: "a", preco: 30, precoBrinde: 10, emPromocao: false, quantidade: 1 }], 30)).toBe(10);
  });
});
