import { describe, expect, it, vi } from "vitest";
import { ehConfirmacao } from "./confirmacao";
import { receberMensagem } from "./entrada";
import { adicionarItem } from "./rascunho";
import { mascararCartao } from "./seguranca";
import type { ProdutoCardapio } from "./tipos";

describe("confirmação", () => {
  it.each(["sim", "Sim, pode fechar!", "pode mandar", "isso aí 👍", "sim, por favor", "sim, com certeza", "isso mesmo, valeu"])("aceita %s", (t) => expect(ehConfirmacao(t)).toBe(true));
  it.each(["não", "sim mas sem cebola", "pode tirar a coca", "sim?", "quero 2", "pode ser com bacon", "já paguei", "[foto]", "sim no cartão", "isso tá errado", "beleza vou pensar", "pode remover a coca", "ok esquece", "manda o cardápio", "por favor"])("recusa %s", (t) =>
    expect(ehConfirmacao(t)).toBe(false),
  );
});

describe("carrinho", () => {
  const pizza: ProdutoCardapio = {
    id: "p", nome: "Açaí", descricao: null, categoria: null, preco: 10, disponivel: true, promocao: 0,
    tamanhos: [{ id: "g", nome: "G", preco: 15 }],
    grupos: [{ id: "x", nome: "Cobertura", minimo: 1, maximo: 1, opcoes: [{ id: "o", nome: "Mel", preco: 1, disponivel: true }] }],
  };
  it("exige tamanho e complemento obrigatório", () => {
    expect(adicionarItem([], [pizza], { produto_id: "p" })).toHaveProperty("erro");
    expect(adicionarItem([], [pizza], { produto_id: "p", tamanho_id: "g" })).toHaveProperty("erro");
    expect(adicionarItem([], [pizza], { produto_id: "p", tamanho_id: "g", opcoes: [{ opcao_id: "o" }] })).toHaveProperty("itens");
  });
  it("recusa quantidade absurda e esgotado", () => {
    expect(adicionarItem([], [pizza], { produto_id: "p", quantidade: -1 })).toHaveProperty("erro");
    expect(adicionarItem([], [{ ...pizza, disponivel: false }], { produto_id: "p" })).toHaveProperty("erro");
  });
});

describe("entrada", () => {
  it("mascara o cartão antes de gravar", async () => {
    const rpc = vi.fn(async () => ({ data: { conversa_id: "c", nova: true }, error: null }));
    await receberMensagem({ rpc }, { lojaId: "L", telefone: "5511999990000", nome: null, wamid: "w", tipo: "text", texto: "4111 1111 1111 1111", midiaId: null, midiaMime: null });
    expect(JSON.stringify(rpc.mock.calls)).not.toContain("4111");
  });
});

describe("cartão", () => {
  it("mascara só o que passa em Luhn", () => {
    expect(mascararCartao("5555-5555-5555-4444")).toBe("[número de cartão removido]");
    expect(mascararCartao("cep 05000-000, tel 11 99999-0000")).toBe("cep 05000-000, tel 11 99999-0000");
  });
});
