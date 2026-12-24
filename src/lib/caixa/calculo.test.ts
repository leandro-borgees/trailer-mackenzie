import { describe, expect, it } from "vitest";
import { dinheiroNaGaveta, dividir, porForma, type Movimento } from "./calculo";

const m = (tipo: Movimento["tipo"], forma: Movimento["forma"], valor: number): Movimento => ({ id: tipo + forma + valor, tipo, forma, valor, motivo: null, criado_em: "" });
const movimentos = [m("venda", "dinheiro", 30.1), m("venda", "pix", 20), m("sangria", "dinheiro", -10), m("estorno", "pix", -20), m("recebimento_fiado", "dinheiro", 0.2)];

describe("caixa", () => {
  it("só dinheiro conta na gaveta", () => expect(dinheiroNaGaveta(100, movimentos)).toBe(120.3));
  it("total por forma ignora sangria e desconta estorno", () => expect(porForma(movimentos).map((f) => f.valor)).toEqual([30.3, 0, 0, 0]));
  it("divide o resto na segunda forma", () => expect(dividir(30, "dinheiro", 10.5, "pix")).toEqual([{ forma: "dinheiro", valor: 10.5 }, { forma: "pix", valor: 19.5 }]));
  it("recusa divisão sem sentido", () => {
    expect(dividir(30, "dinheiro", 30, "pix")).toBeNull();
    expect(dividir(30, "pix", 10, "pix")).toBeNull();
  });
});
