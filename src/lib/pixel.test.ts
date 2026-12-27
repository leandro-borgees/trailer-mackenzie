import { describe, expect, it } from "vitest";
import { pixelValido } from "./pixel";

describe("ID do Pixel da Meta", () => {
  it("só aceita os números do ID, porque ele vai pra dentro de um script", () => {
    expect(pixelValido("123456789012345")).toBe(true);
    for (const ruim of ["", "123", "12345678901234567890123", "1234567890'); alert(1)//", " 123456789012345", null, undefined]) expect(pixelValido(ruim)).toBe(false);
  });
});
