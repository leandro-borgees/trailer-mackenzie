import { describe, expect, it } from "vitest";
import { aplicarPromocoes, type PromocaoVigente } from "./aplicar";
import type { Produto } from "@/lib/types";

const produto = (over: Partial<Produto> = {}): Produto =>
  ({ id: "p1", loja_id: "l1", nome: "X", descricao: null, categoria: "Lanches", preco: 20, imagem_url: null, disponivel_hoje: true, ativo: true, criado_em: "", tamanhos: [], grupos: [], ...over }) as Produto;

describe("aplicarPromocoes", () => {
  it("sem promoção, devolve os produtos sem mudar nada", () => {
    expect(aplicarPromocoes([produto()], [])).toEqual([produto()]);
  });

  it("aplica o desconto e carrega o frete_gratis da promoção vigente", () => {
    const promo: PromocaoVigente = { percentual: 10, escopo: "produto", produto_id: "p1", categoria: null, frete_gratis: true };
    const [r] = aplicarPromocoes([produto()], [promo]);
    expect(r.preco).toBe(18);
    expect(r.preco_original).toBe(20);
    expect(r.desconto_percentual).toBe(10);
    expect(r.frete_gratis_promocao).toBe(true);
  });

  it("entre duas promoções que valem, usa a de maior percentual (sem acumular)", () => {
    const categoria: PromocaoVigente = { percentual: 5, escopo: "categoria", produto_id: null, categoria: "Lanches", frete_gratis: false };
    const doProduto: PromocaoVigente = { percentual: 15, escopo: "produto", produto_id: "p1", categoria: null, frete_gratis: true };
    const [r] = aplicarPromocoes([produto()], [categoria, doProduto]);
    expect(r.desconto_percentual).toBe(15);
    expect(r.frete_gratis_promocao).toBe(true);
  });
});
