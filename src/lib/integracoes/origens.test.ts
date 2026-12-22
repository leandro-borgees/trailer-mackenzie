import { describe, expect, it } from "vitest";
import { nomeOrigem, origemExibida } from "./origens";

describe("origemExibida", () => {
  it("usa o canal WhatsApp sem mudar a origem das demais", () => {
    expect(nomeOrigem(origemExibida({ origem: "proprio", canal: "whatsapp" }))).toBe("WhatsApp");
    expect(origemExibida({ origem: "ifood", canal: null })).toBe("ifood");
    // view ainda sem a coluna canal
    expect(origemExibida({})).toBe("proprio");
  });
});
