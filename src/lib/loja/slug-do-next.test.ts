import { describe, expect, it } from "vitest";
import { comLojaENext, slugDoNext } from "./slug-do-next";

describe("comLojaENext", () => {
  it("leva o que existir", () => {
    expect(comLojaENext("a", "/l/a/pagamento")).toBe("?loja=a&next=%2Fl%2Fa%2Fpagamento");
    expect(comLojaENext("a", null)).toBe("?loja=a");
    expect(comLojaENext(null, "/x")).toBe("?next=%2Fx");
    expect(comLojaENext(null, null)).toBe("");
  });
});

describe("slugDoNext", () => {
  it("tira a loja do caminho de volta", () => {
    expect(slugDoNext("/l/loja-teste/pagamento")).toBe("loja-teste");
    expect(slugDoNext("/l/loja-teste")).toBe("loja-teste");
    expect(slugDoNext("/l/loja-teste?x=1")).toBe("loja-teste");
  });
  it("ignora o que não é caminho de loja", () => {
    expect(slugDoNext(undefined)).toBeNull();
    expect(slugDoNext("/mesaviva/entrar")).toBeNull();
    expect(slugDoNext("https://x.com/l/a/")).toBeNull();
  });
});
