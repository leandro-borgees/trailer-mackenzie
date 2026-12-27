import { describe, expect, it } from "vitest";
import type { Produto } from "@/lib/types";
import { sugerir } from "./sugestao";

const p = (id: string, categoria: string, extra: Partial<Produto> = {}): Produto =>
  ({ id, nome: id, categoria, preco: 10, ativo: true, disponivel_hoje: true, tamanhos: [], gerenciar_estoque: false, estoque_quantidade: null, ...extra }) as Produto;

const cardapio = [p("x", "Lanches"), p("suco", "Bebidas"), p("brownie", "Sobremesas"), p("pudim", "Doces")];

describe("sugestão no carrinho", () => {
  it("sugere sobremesa antes de bebida pra quem só pediu lanche", () => {
    expect(sugerir(cardapio, [cardapio[0]]).map((s) => s.id)).toEqual(["brownie", "pudim", "suco"]);
  });
  it("não repete o que a pessoa já tem: nem o item nem a categoria", () => {
    expect(sugerir(cardapio, [cardapio[0], cardapio[2]]).map((s) => s.id)).toEqual(["suco"]);
  });
  it("só entra o que dá pra adicionar com um toque", () => {
    const fora = [
      p("a", "Sobremesas", { disponivel_hoje: false }),
      p("b", "Sobremesas", { tamanhos: [{ id: "t" } as Produto["tamanhos"][number]] }),
      p("c", "Sobremesas", { grupos: [{ minimo: 1 } as NonNullable<Produto["grupos"]>[number]] }),
      p("d", "Sobremesas", { gerenciar_estoque: true, estoque_quantidade: 0 }),
      p("e", "Sobremesas", { rascunho: true }),
    ];
    expect(sugerir([...fora, p("ok", "Sobremesas", { grupos: [{ minimo: 0 } as NonNullable<Produto["grupos"]>[number]] })], [cardapio[0]]).map((s) => s.id)).toEqual(["ok"]);
  });
  it("carrinho vazio não sugere nada, e há um limite", () => {
    expect(sugerir(cardapio, [])).toEqual([]);
    expect(sugerir(cardapio, [cardapio[0]], 1)).toHaveLength(1);
  });
});
