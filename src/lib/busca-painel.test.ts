import { describe, expect, it } from "vitest";
import { faixaDoCodigo, termoDeBusca } from "./busca-painel";

describe("busca do painel", () => {
  it("limpa o que viraria filtro", () => {
    expect(termoDeBusca('a%,(b)"*_')).toBe("a b");
  });
  it("código do pedido vira faixa de uuid", () => {
    expect(faixaDoCodigo("#AB154B9")).toEqual(["ab154b90-0000-0000-0000-000000000000", "ab154b9f-ffff-ffff-ffff-ffffffffffff"]);
    expect(faixaDoCodigo("Maria")).toBeNull();
  });
});
