import { describe, expect, it, vi } from "vitest";

// o módulo importa banco e cliente HTTP: aqui só a regra de `executarPublicacao` é exercitada
vi.mock("@/lib/supabase/service-role", () => ({ createServiceRoleClient: () => ({}) }));
vi.mock("./client", () => ({ ifoodFetch: vi.fn(), ifoodPost: vi.fn(), ifoodPut: vi.fn() }));
vi.mock("./importar-cardapio", () => ({ contasCatalogo: vi.fn(), resolverFonte: vi.fn() }));

import { ErroIfood } from "./config";
import type { ProdutoParaIfood } from "./catalogo-escrita";
import { executarPublicacao, type IoPublicacao } from "./publicar-item";

const produto: ProdutoParaIfood = { id: "p1", nome: "X-Burger", descricao: null, categoria: "Lanches", preco: 12, disponivel: true, tamanhos: [], grupos: [] };

function io(sobrepor: Partial<IoPublicacao> = {}) {
  const chamadas: string[] = [];
  const base: IoPublicacao = {
    listarCategorias: async () => (chamadas.push("listar"), [{ id: "c1", name: "Lanches" }]),
    criarCategoria: async () => (chamadas.push("criarCategoria"), { id: "novo" }),
    enviarItem: async () => void chamadas.push("enviar"),
    gravarVinculo: async () => void chamadas.push("vinculo"),
  };
  return { io: { ...base, ...sobrepor }, chamadas };
}

describe("executarPublicacao", () => {
  it("produto novo: reaproveita a categoria existente, envia e só então grava o vínculo", async () => {
    const t = io();
    const r = await executarPublicacao(produto, undefined, t.io);
    expect(t.chamadas).toEqual(["listar", "enviar", "vinculo"]);
    expect(r).toMatchObject({ categoriaId: "c1", criado: true });
  });

  it("categoria com outra caixa/acento não é recriada", async () => {
    const t = io({ listarCategorias: async () => [{ id: "c9", name: "LANCHÉS" }] });
    const r = await executarPublicacao(produto, undefined, t.io);
    expect(r.categoriaId).toBe("c9");
    expect(t.chamadas).not.toContain("criarCategoria");
  });

  it("categoria ausente é criada uma vez", async () => {
    const t = io({ listarCategorias: async () => [] });
    const r = await executarPublicacao(produto, undefined, t.io);
    expect(t.chamadas.filter((c) => c === "criarCategoria")).toHaveLength(1);
    expect(r.categoriaId).toBe("novo");
  });

  it("produto já vinculado: atualiza o mesmo item (criado: false)", async () => {
    let enviado: { item: { id: string } } | undefined;
    const t = io({ enviarItem: async (c) => void (enviado = c) });
    const r = await executarPublicacao(produto, "item-do-ifood", t.io);
    expect(enviado?.item.id).toBe("item-do-ifood");
    expect(r).toMatchObject({ itemId: "item-do-ifood", criado: false });
  });

  it("5xx temporário no envio repete e termina bem", async () => {
    let n = 0;
    const t = io({ enviarItem: async () => { if (n++ < 1) throw new ErroIfood("x", 502, 503); } });
    await executarPublicacao(produto, undefined, t.io);
    expect(n).toBe(2);
  });

  it("falha no envio: o vínculo NÃO é gravado", async () => {
    const t = io({ enviarItem: async () => { throw new ErroIfood("x", 502, 400); } });
    await expect(executarPublicacao(produto, undefined, t.io)).rejects.toMatchObject({ statusOrigem: 400 });
    expect(t.chamadas).not.toContain("vinculo");
  });

  it("produto inválido: nenhuma chamada ao iFood", async () => {
    const t = io();
    await expect(executarPublicacao({ ...produto, nome: "x".repeat(101) }, undefined, t.io)).rejects.toThrow(/100/);
    expect(t.chamadas).toEqual([]);
  });
});
