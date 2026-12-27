import { describe, expect, it } from "vitest";
import { tipoDaTroca } from "./troca";

describe("tipoDaTroca (sentido do deslize entre abas)", () => {
  it("aba à direita entra pela direita", () => expect(tipoDaTroca(0, 2)).toEqual(["mv-frente"]));
  it("aba à esquerda entra pela esquerda", () => expect(tipoDaTroca(3, 1)).toEqual(["mv-tras"]));
  it("mesma aba não anima", () => expect(tipoDaTroca(1, 1)).toEqual([]));
  it("tela fora do menu não anima", () => expect(tipoDaTroca(-1, 2)).toEqual([]));
});
