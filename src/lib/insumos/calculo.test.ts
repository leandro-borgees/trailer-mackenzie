import { describe, expect, it } from "vitest";
import { capacidade, consumoDoCarrinho, custoDaFicha, estoqueBaixo, lerNumero, linhasDoTamanho, paraBase, type Ingrediente, type LinhaFicha } from "./calculo";

const ing = (id: string, saldo: number, extra: Partial<Ingrediente> = {}): Ingrediente => ({ id, nome: id, base: "g", saldo, reservado: 0, minimo: null, custo: null, ...extra });
const linha = (ingredienteId: string, quantidade: number, extra: Partial<LinhaFicha> = {}): LinhaFicha => ({ ingredienteId, quantidade, tamanhoId: null, opcaoId: null, ...extra });
const mapa = (...l: Ingrediente[]) => new Map(l.map((i) => [i.id, i]));

describe("unidades", () => {
  it("converte kg em g e L em mL", () => {
    expect(paraBase(1, "kg", "g")).toBe(1000);
    expect(paraBase(1.5, "L", "ml")).toBe(1500);
    expect(paraBase(0.0305, "kg", "g")).toBe(30.5);
  });
  it("recusa unidades incompatíveis", () => {
    expect(paraBase(1, "kg", "ml")).toBeNull();
    expect(paraBase(1, "un", "g")).toBeNull();
  });
  it("lê número em pt-BR", () => {
    expect(lerNumero("1.500,25")).toBe(1500.25);
    expect(lerNumero("0.5")).toBe(0.5);
    expect(lerNumero("")).toBeNull();
    expect(lerNumero("-3")).toBeNull();
  });
});

describe("consumo", () => {
  const prato = [linha("cheddar", 30)];
  const combo = [linha("cheddar", 60)];
  it("soma itens diferentes no mesmo saldo: 4 pratos + 3 combos = 300 g", () => {
    const c = consumoDoCarrinho([
      { quantidade: 4, tamanhoId: null, opcoes: [], ficha: prato },
      { quantidade: 3, tamanhoId: null, opcoes: [], ficha: combo },
    ]);
    expect(c.get("cheddar")).toBe(300);
  });
  it("linhas do tamanho substituem a base", () => {
    const f = [linha("cheddar", 30), linha("cheddar", 50, { tamanhoId: "G" })];
    expect(linhasDoTamanho(f, "G").map((l) => l.quantidade)).toEqual([50]);
    expect(linhasDoTamanho(f, "P").map((l) => l.quantidade)).toEqual([30]);
    expect(linhasDoTamanho(f, null).map((l) => l.quantidade)).toEqual([30]);
  });
  it("adicional soma por unidade escolhida, e só quando escolhido", () => {
    const f = [linha("cheddar", 30), linha("cheddar", 20, { opcaoId: "extra" })];
    expect(consumoDoCarrinho([{ quantidade: 2, tamanhoId: null, opcoes: [{ id: "extra", quantidade: 2 }], ficha: f }]).get("cheddar")).toBe(140);
    expect(consumoDoCarrinho([{ quantidade: 2, tamanhoId: null, opcoes: [], ficha: f }]).get("cheddar")).toBe(60);
  });
  it("opção sem ficha não consome nada", () => {
    expect(consumoDoCarrinho([{ quantidade: 1, tamanhoId: null, opcoes: [{ id: "sem-ficha", quantidade: 3 }], ficha: prato }]).get("cheddar")).toBe(30);
  });
  it("não acumula erro de ponto flutuante", () => {
    expect(consumoDoCarrinho([{ quantidade: 3, tamanhoId: null, opcoes: [], ficha: [linha("sal", 0.1)] }]).get("sal")).toBe(0.3);
  });
});

describe("capacidade", () => {
  it("240 g: 8 pratos de 30 g ou 4 combos de 60 g", () => {
    const m = mapa(ing("cheddar", 240));
    expect(capacidade([linha("cheddar", 30)], m)?.unidades).toBe(8);
    expect(capacidade([linha("cheddar", 60)], m)?.unidades).toBe(4);
  });
  it("depois de 2 combos (120 g) o prato cai pra 4", () => {
    expect(capacidade([linha("cheddar", 30)], mapa(ing("cheddar", 120)))?.unidades).toBe(4);
  });
  it("aponta o ingrediente limitante", () => {
    expect(capacidade([linha("cheddar", 30), linha("bacon", 25)], mapa(ing("cheddar", 240), ing("bacon", 60)))).toEqual({ unidades: 2, limitante: "bacon" });
  });
  it("desconta o reservado e não fica negativa", () => {
    expect(capacidade([linha("cheddar", 30)], mapa(ing("cheddar", 240, { reservado: 90 })))?.unidades).toBe(5);
    expect(capacidade([linha("cheddar", 30)], mapa(ing("cheddar", -10)))?.unidades).toBe(0);
  });
  it("sem linhas, não há capacidade", () => {
    expect(capacidade([], mapa())).toBeNull();
  });
});

describe("custo e alerta", () => {
  it("soma o custo do mockup e marca parcial quando falta um", () => {
    const m = mapa(ing("cheddar", 0, { custo: 0.03 }), ing("bacon", 0, { custo: 0.044 }), ing("pao", 0));
    expect(custoDaFicha([linha("cheddar", 30), linha("bacon", 25)], m)).toEqual({ centavos: 200, semCusto: [] });
    expect(custoDaFicha([linha("cheddar", 30), linha("pao", 1)], m)).toEqual({ centavos: 90, semCusto: ["pao"] });
  });
  it("custo zero informado não é custo faltando", () => {
    expect(custoDaFicha([linha("agua", 10)], mapa(ing("agua", 0, { custo: 0 }))).semCusto).toEqual([]);
  });
  it("estoque baixo abaixo do mínimo ou sem disponível", () => {
    expect(estoqueBaixo(ing("c", 240, { minimo: 300 }))).toBe(true);
    expect(estoqueBaixo(ing("c", 300, { minimo: 300 }))).toBe(false);
    expect(estoqueBaixo(ing("c", 50, { reservado: 50 }))).toBe(true);
    expect(estoqueBaixo(ing("c", 50))).toBe(false);
  });
});
