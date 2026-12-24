import { describe, expect, it } from "vitest";
import { linkWhatsapp } from "./whatsapp-link";

describe("linkWhatsapp", () => {
  it("aceita celular com ou sem máscara e 55", () => {
    expect(linkWhatsapp("(11) 98765-4321", "Oi a b")).toBe("https://wa.me/5511987654321?text=Oi%20a%20b");
    expect(linkWhatsapp("+55 11 98765-4321", "x")).toContain("wa.me/5511987654321");
  });
  it("recusa fixo, vazio e número curto", () => {
    expect(linkWhatsapp("(11) 3456-7890", "x")).toBeNull();
    expect(linkWhatsapp("", "x")).toBeNull();
    expect(linkWhatsapp(null, "x")).toBeNull();
    expect(linkWhatsapp("987654321", "x")).toBeNull();
  });
});
