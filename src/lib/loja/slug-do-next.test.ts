import { describe, expect, it } from "vitest";
import { slugDoNext } from "./slug-do-next";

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
