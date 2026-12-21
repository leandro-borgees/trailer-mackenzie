import { describe, expect, it } from "vitest";
import { acharCategoria, corpoDaCategoria, corpoDoItem, nomeDaCategoria, normalizarNome, validarItem, type ProdutoParaIfood } from "./catalogo-escrita";

const base: ProdutoParaIfood = {
  id: "p1",
  nome: "X-Burger",
  descricao: "Pão, carne e queijo",
  categoria: "Lanches",
  preco: 12.5,
  disponivel: true,
  tamanhos: [],
  grupos: [],
};
const comGrupos: ProdutoParaIfood = {
  ...base,
  grupos: [
    { id: "g1", ifood_grupo_id: null, nome: "Bebida", minimo: 1, maximo: 1, opcoes: [{ id: "o1", ifood_opcao_id: null, nome: "Coca", preco: 8, disponivel: true }, { id: "o2", ifood_opcao_id: null, nome: "Suco", preco: 0, disponivel: false }] },
    { id: "g2", ifood_grupo_id: "grupo-ifood", nome: "Extras", minimo: 0, maximo: 3, opcoes: [{ id: "o3", ifood_opcao_id: "opcao-ifood", nome: "Bacon", preco: 5.5, disponivel: true }] },
  ],
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("categoria", () => {
  it("categoria vazia vira Geral", () => {
    expect(nomeDaCategoria({ ...base, categoria: null })).toBe("Geral");
    expect(nomeDaCategoria({ ...base, categoria: "  " })).toBe("Geral");
    expect(nomeDaCategoria(base)).toBe("Lanches");
  });
  it("acha a categoria ignorando caixa, acento e espaços", () => {
    const cats = [{ id: "c1", name: "Lanches" }, { id: "c2", name: "Bebidas" }];
    for (const nome of [" lanches ", "LANCHES", "Lanchés", "Lanches  "]) expect(acharCategoria(cats, nome)?.id).toBe("c1");
    expect(acharCategoria(cats, "Doces")).toBeUndefined();
    expect(normalizarNome("  Pão   de Queijo ")).toBe("pao de queijo");
  });
  it("corpo da categoria", () => {
    expect(corpoDaCategoria("Lanches")).toEqual({ name: "Lanches", status: "AVAILABLE", template: "DEFAULT" });
  });
});

describe("corpoDoItem", () => {
  it("item simples: ids UUID v4, externalCode do Trailler, sem grupos", () => {
    const c = corpoDoItem(base, "cat-1");
    expect(c.item.id).toMatch(UUID);
    expect(c.item).toMatchObject({ type: "DEFAULT", categoryId: "cat-1", status: "AVAILABLE", price: { value: 12.5 }, externalCode: "TRL-p1" });
    expect(c.products).toHaveLength(1);
    expect(c.products[0]).toMatchObject({ name: "X-Burger", description: "Pão, carne e queijo" });
    expect(c.products[0].optionGroups ?? []).toEqual([]);
    expect(c.optionGroups).toEqual([]);
    expect(c.options).toEqual([]);
  });
  it("ids são estáveis: reenviar gera o mesmo corpo", () => {
    expect(corpoDoItem(comGrupos, "c")).toEqual(corpoDoItem(comGrupos, "c"));
  });
  it("com itemIdExistente usa esse id (atualização)", () => {
    expect(corpoDoItem(base, "c", "id-do-ifood").item.id).toBe("id-do-ifood");
  });
  it("grupos: mínimo/máximo, preços com 2 casas, opção pausada, ids do iFood reaproveitados", () => {
    const c = corpoDoItem(comGrupos, "c");
    expect(c.optionGroups).toHaveLength(2);
    const [g1, g2] = c.optionGroups;
    expect(g1).toMatchObject({ name: "Bebida", status: "AVAILABLE" });
    expect(g2.id).toBe("grupo-ifood");
    expect(c.products[0].optionGroups).toEqual([{ id: g1.id, min: 1, max: 1 }, { id: "grupo-ifood", min: 0, max: 3 }]);
    expect(g1.optionIds).toHaveLength(2);
    const suco = c.options.find((o) => o.price.value === 0)!;
    expect(suco.status).toBe("UNAVAILABLE");
    expect(c.options.find((o) => o.id === "opcao-ifood")!.price.value).toBe(5.5);
    // toda opção aponta para um produto que existe
    for (const o of c.options) expect(c.products.some((p) => p.id === o.productId)).toBe(true);
    for (const g of c.optionGroups) for (const id of g.optionIds) expect(c.options.some((o) => o.id === id)).toBe(true);
  });
  it("tamanhos viram grupo Tamanho obrigatório; preço base é o menor tamanho", () => {
    const p = { ...base, preco: 10, tamanhos: [{ nome: "Pequeno", preco: 10 }, { nome: "Grande", preco: 16.5 }] };
    const c = corpoDoItem(p, "c");
    expect(c.item.price.value).toBe(10);
    const g = c.optionGroups.find((x) => x.name === "Tamanho")!;
    expect(g).toBeTruthy();
    expect(c.products[0].optionGroups).toContainEqual({ id: g.id, min: 1, max: 1 });
    const precos = g.optionIds.map((id) => c.options.find((o) => o.id === id)!.price.value);
    expect(precos).toEqual([0, 6.5]);
  });
  it("produto pausado vai como UNAVAILABLE", () => {
    expect(corpoDoItem({ ...base, disponivel: false }, "c").item.status).toBe("UNAVAILABLE");
  });
  it("recusa produto inválido com a lista de problemas", () => {
    expect(() => corpoDoItem({ ...base, nome: "x".repeat(101) }, "c")).toThrow(/100/);
  });
});

describe("canais (contextModifiers)", () => {
  it("preço e status por canal; o status do canal herda o do item (o iFood exige status)", () => {
    const c = corpoDoItem({ ...base, canais: [{ contexto: "WHITELABEL", preco: 14, disponivel: false }, { contexto: "INDOOR", preco: 11.5 }] }, "c");
    expect(c.item.contextModifiers).toEqual([
      { catalogContext: "WHITELABEL", price: { value: 14 }, status: "UNAVAILABLE" },
      { catalogContext: "INDOOR", price: { value: 11.5 }, status: "AVAILABLE" },
    ]);
  });
  it("sem canais não manda contextModifiers", () => {
    expect(corpoDoItem(base, "c").item).not.toHaveProperty("contextModifiers");
  });
  it("recusa canal repetido e preço de canal zero", () => {
    expect(validarItem({ ...base, canais: [{ contexto: "INDOOR", preco: 1 }, { contexto: "INDOOR", preco: 2 }] })[0]).toMatch(/mais de uma vez/);
    expect(validarItem({ ...base, canais: [{ contexto: "WHITELABEL", preco: 0 }] })[0]).toMatch(/Cardápio Digital/);
  });
});

describe("horários (shifts)", () => {
  it("vira shifts com HH:mm:ss e um booleano por dia", () => {
    const c = corpoDoItem({ ...base, horarios: [{ dias: ["monday", "friday"], inicio: "18:00", fim: "23:30" }] }, "c");
    expect(c.item.shifts).toEqual([{ startTime: "18:00:00", endTime: "23:30:00", monday: true, tuesday: false, wednesday: false, thursday: false, friday: true, saturday: false, sunday: false }]);
  });
  it("sem horário não manda shifts", () => {
    expect(corpoDoItem(base, "c").item).not.toHaveProperty("shifts");
  });
  it("recusa hora inválida, início depois do fim e nenhum dia", () => {
    expect(validarItem({ ...base, horarios: [{ dias: ["monday"], inicio: "25:00", fim: "26:00" }] })[0]).toMatch(/HH:mm/);
    expect(validarItem({ ...base, horarios: [{ dias: ["monday"], inicio: "20:00", fim: "10:00" }] })[0]).toMatch(/antes do fim/);
    expect(validarItem({ ...base, horarios: [{ dias: [], inicio: "10:00", fim: "11:00" }] })[0]).toMatch(/ao menos um dia/);
  });
});

describe("validarItem", () => {
  it("limites do iFood", () => {
    expect(validarItem(base)).toEqual([]);
    expect(validarItem({ ...base, nome: "x".repeat(100) })).toEqual([]);
    expect(validarItem({ ...base, nome: "x".repeat(101) })[0]).toMatch(/100/);
    expect(validarItem({ ...base, nome: "  " })[0]).toMatch(/nome/i);
    expect(validarItem({ ...base, descricao: "d".repeat(501) })[0]).toMatch(/500/);
    expect(validarItem({ ...base, preco: 0 })[0]).toMatch(/preço/i);
    expect(validarItem({ ...base, preco: -1 })[0]).toMatch(/preço/i);
  });
  it("aceita textos em es-CO e en-US com acentos", () => {
    expect(validarItem({ ...base, nome: "Hamburguesa Año", descricao: "Queso y piña" })).toEqual([]);
    expect(validarItem({ ...base, nome: "Cheeseburger", descricao: "Chef's choice" })).toEqual([]);
  });
});
