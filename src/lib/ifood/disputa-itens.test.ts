import { describe, expect, it } from "vitest";
import { resolverItensDisputa } from "./disputa-itens";

const itensDoPedido = [
  { nome_produto_no_momento: "Hambúrguer Bacon", origem_item_id: "item-1", opcoes: [{ id_externo: "opt-1", nome: "Banana" }] },
  { nome_produto_no_momento: "Refrigerante", origem_item_id: "item-2", opcoes: null },
];

describe("resolverItensDisputa", () => {
  it("resolve item pelo origem_item_id", () => {
    expect(resolverItensDisputa([{ id: "item-1", quantidade: 2, motivo: "Veio errado", nivel: "item" }], itensDoPedido)).toEqual([
      { nome: "Hambúrguer Bacon", quantidade: 2, motivo: "Veio errado" },
    ]);
  });

  it("resolve complemento pelo id_externo da opção", () => {
    expect(resolverItensDisputa([{ id: "opt-1", quantidade: 1, motivo: null, nivel: "complemento" }], itensDoPedido)).toEqual([
      { nome: "Banana", quantidade: 1, motivo: null },
    ]);
  });

  it("cai num nome genérico quando não acha o item/opção", () => {
    expect(resolverItensDisputa([{ id: "sumiu", quantidade: 1, motivo: null, nivel: "item" }], itensDoPedido)).toEqual([
      { nome: "Item do pedido", quantidade: 1, motivo: null },
    ]);
    expect(resolverItensDisputa([{ id: "sumiu", quantidade: 1, motivo: null, nivel: "complemento" }], itensDoPedido)).toEqual([
      { nome: "Complemento do pedido", quantidade: 1, motivo: null },
    ]);
  });
});
