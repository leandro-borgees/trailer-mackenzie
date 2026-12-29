import { describe, expect, it } from "vitest";
import { grupoVazio, limparRascunho, paraRascunho, validarGrupos, type GrupoRascunho } from "./complementos";

const valido = (): GrupoRascunho => ({
  nome: "Adicionais",
  minimo: "0",
  maximo: "2",
  opcoes: [{ nome: "Bacon", preco: "4", disponivel: true }],
});

describe("validarGrupos", () => {
  it("aceita um grupo válido e uma lista vazia", () => {
    expect(validarGrupos([valido()])).toBeNull();
    expect(validarGrupos([])).toBeNull();
  });

  it("recusa grupo sem nome, sem opção ou com preço inválido", () => {
    expect(validarGrupos([{ ...valido(), nome: " " }])).toContain("nome");
    expect(validarGrupos([{ ...valido(), opcoes: [] }])).toContain("pelo menos uma opção");
    expect(validarGrupos([{ ...valido(), opcoes: [{ nome: "X", preco: "-1", disponivel: true }] }])).toContain("preço");
    expect(validarGrupos([{ ...valido(), opcoes: [{ nome: "X", preco: "", disponivel: true }] }])).toContain("preço");
  });

  it("recusa mínimo/máximo que o banco não aceita", () => {
    expect(validarGrupos([{ ...valido(), maximo: "0" }])).toContain("máximo");
    expect(validarGrupos([{ ...valido(), minimo: "3", maximo: "2" }])).toContain("menor que o mínimo");
    expect(validarGrupos([{ ...valido(), minimo: "-1" }])).toContain("mínimo");
    expect(validarGrupos([{ ...valido(), maximo: "1.5" }])).toContain("máximo");
  });

  it("recusa limite de repetição inválido, mas aceita quando é 1 ou mais", () => {
    expect(validarGrupos([{ ...valido(), opcoes: [{ nome: "Bacon", preco: "4", disponivel: true, limite: "0" }] }])).toContain("limite de repetição");
    expect(validarGrupos([{ ...valido(), opcoes: [{ nome: "Bacon", preco: "4", disponivel: true, limite: "abc" }] }])).toContain("limite de repetição");
    expect(validarGrupos([{ ...valido(), opcoes: [{ nome: "Bacon", preco: "4", disponivel: true, limite: "2" }] }])).toBeNull();
    expect(validarGrupos([{ ...valido(), opcoes: [{ nome: "Bacon", preco: "4", disponivel: true, limite: "" }] }])).toBeNull();
  });

  it("recusa grupo obrigatório sem nenhuma opção disponível", () => {
    const g: GrupoRascunho = { ...valido(), minimo: "1", opcoes: [{ nome: "Bacon", preco: "4", disponivel: false }] };
    expect(validarGrupos([g])).toContain("obrigatório");
  });
});

describe("rascunho", () => {
  it("converte do banco preservando ids e vínculo com o iFood", () => {
    const r = paraRascunho([
      {
        id: "g1",
        produto_id: "p1",
        nome: "Molho",
        minimo: 1,
        maximo: 1,
        ordem: 0,
        ifood_grupo_id: "ifood-g",
        opcoes: [{ id: "o1", grupo_id: "g1", nome: "Casa", preco: 1.5, disponivel: true, ordem: 0, ifood_opcao_id: "ifood-o" }],
      } as never,
    ]);
    expect(r[0]).toMatchObject({ id: "g1", minimo: "1", maximo: "1", ifood_grupo_id: "ifood-g" });
    expect(r[0].opcoes[0]).toMatchObject({ id: "o1", preco: "1.5", ifood_opcao_id: "ifood-o" });
  });

  it("limpa opções sem nome e grupos vazios", () => {
    const limpo = limparRascunho([{ ...valido(), opcoes: [{ nome: "Bacon", preco: "4", disponivel: true }, { nome: "  ", preco: "1", disponivel: true }] }, { ...grupoVazio(), opcoes: [] }]);
    expect(limpo).toHaveLength(1);
    expect(limpo[0].opcoes).toHaveLength(1);
  });
});
