import { describe, expect, it } from "vitest";
import { lerCsv, lerCsvComCabecalho } from "./csv";

describe("lerCsv", () => {
  it("separa por vírgula e respeita aspas com vírgula/quebra de linha dentro", () => {
    expect(lerCsv("a,b,c\n1,2,3")).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
    expect(lerCsv('nome,obs\n"Silva, João","linha1\nlinha2"')).toEqual([
      ["nome", "obs"],
      ["Silva, João", "linha1\nlinha2"],
    ]);
  });

  it("aceita ponto-e-vírgula e ignora linhas totalmente vazias", () => {
    expect(lerCsv("a;b\n\n1;2\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});

describe("lerCsvComCabecalho", () => {
  it("acha a coluna certa mesmo com acento/maiúscula diferente e ordem trocada", () => {
    const linhas = lerCsvComCabecalho("Celular,Nome\n(11) 99999-0000,João", {
      nome: ["nome"],
      celular: ["celular", "telefone"],
    });
    expect(linhas).toEqual([{ nome: "João", celular: "(11) 99999-0000" }]);
  });

  it("devolve string vazia pra coluna ausente, sem quebrar", () => {
    const linhas = lerCsvComCabecalho("nome\nAna", { nome: ["nome"], email: ["email"] });
    expect(linhas).toEqual([{ nome: "Ana", email: "" }]);
  });
});
