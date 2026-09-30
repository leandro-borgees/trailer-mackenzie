import { describe, expect, it } from "vitest";
import { mapearCatalogoIfood } from "./catalogo-mapper";

// Formato real lido da loja de teste do iFood (ids encurtados).
const categorias = [
  {
    id: "cat-1",
    name: "Lanches (teste Trailler)",
    status: "AVAILABLE",
    template: "DEFAULT",
    items: [
      {
        id: "item-burger",
        name: "X-Burger (teste)",
        description: "Hambúrguer artesanal com queijo e molho da casa.",
        status: "AVAILABLE",
        imagePath: "",
        price: { value: 22 },
        optionGroups: [
          {
            id: "g-adic",
            name: "Adicionais",
            min: 0,
            max: 2,
            options: [
              { id: "o-bacon", name: "Bacon", status: "AVAILABLE", index: 0, price: { value: 4 } },
              { id: "o-queijo", name: "Queijo extra", status: "AVAILABLE", index: 1, price: { value: 3 } },
            ],
          },
          {
            id: "g-molho",
            name: "Escolha o molho",
            min: 1,
            max: 1,
            options: [
              { id: "o-m1", name: "Molho da casa", status: "AVAILABLE", index: 0, price: { value: 0 } },
              { id: "o-m2", name: "Molho barbecue", status: "UNAVAILABLE", index: 1, price: { value: 1.5 } },
            ],
          },
        ],
      },
      { id: "item-refri", name: "Refrigerante lata (teste)", description: "350 ml", status: "UNAVAILABLE", price: { value: 6 }, optionGroups: [] },
    ],
  },
  { id: "cat-2", name: "Pizzas", template: "PIZZA", items: [{ id: "p1", name: "Calabresa", price: { value: 40 } }] },
];

describe("mapearCatalogoIfood", () => {
  const { produtos, avisos } = mapearCatalogoIfood(categorias);

  it("importa itens da categoria DEFAULT com categoria, preço e disponibilidade", () => {
    expect(produtos.map((p) => p.nome)).toEqual(["X-Burger (teste)", "Refrigerante lata (teste)"]);
    expect(produtos[0]).toMatchObject({ ifood_item_id: "item-burger", categoria: "Lanches (teste Trailler)", preco: 22, disponivel: true, imagem_url: null });
    expect(produtos[1].disponivel).toBe(false);
  });

  it("mapeia grupos com mínimo/máximo e opções com preço e disponibilidade", () => {
    const [adic, molho] = produtos[0].grupos;
    expect(adic).toMatchObject({ nome: "Adicionais", minimo: 0, maximo: 2, ordem: 0 });
    expect(adic.opcoes.map((o) => [o.nome, o.preco])).toEqual([["Bacon", 4], ["Queijo extra", 3]]);
    expect(molho).toMatchObject({ minimo: 1, maximo: 1, ordem: 1 });
    expect(molho.opcoes[1]).toMatchObject({ nome: "Molho barbecue", preco: 1.5, disponivel: false });
  });

  it("ignora categoria de pizza e avisa", () => {
    expect(produtos.some((p) => p.nome === "Calabresa")).toBe(false);
    expect(avisos.join(" ")).toContain("Pizzas");
  });

  it("monta URL de imagem pelo CDN quando vem só o caminho", () => {
    const r = mapearCatalogoIfood([{ name: "C", items: [{ id: "i", name: "N", price: { value: 1 }, imagePath: "abc/foto.jpg" }] }]);
    expect(r.produtos[0].imagem_url).toBe("https://static-images.ifood.com.br/image/upload/t_high/pratos/abc/foto.jpg");
  });

  it("respeita as restrições do banco (max >= 1, max >= min) e não quebra com vazio", () => {
    const r = mapearCatalogoIfood([{ name: "C", items: [{ id: "i", name: "N", price: { value: 1 }, optionGroups: [{ id: "g", name: "G", min: 3, max: 0, options: [] }] }] }]);
    expect(r.produtos[0].grupos[0]).toMatchObject({ minimo: 1, maximo: 1 });
    expect(mapearCatalogoIfood(null)).toEqual({ produtos: [], avisos: [] });
  });
});
