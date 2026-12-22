import { describe, expect, it } from "vitest";
import { contraste, derivarTema } from "./cores";

describe("cor da loja", () => {
  it.each(["#ff7a00", "#7c1c1c", "#f5c400", "#1565c0", "#ffffff", "#000000", "#777777"])(
    "%s continua legível",
    (cor) => {
      const t = derivarTema(cor);
      expect(t.loja).toBe(cor);
      expect(contraste(t.lojaOn, t.loja)).toBeGreaterThanOrEqual(4.5);
      for (const fundo of ["#ffffff", "#f3f4f6", "#ecedef"]) {
        expect(contraste(t.lojaTexto, fundo)).toBeGreaterThanOrEqual(4.5);
      }
    },
  );
});
