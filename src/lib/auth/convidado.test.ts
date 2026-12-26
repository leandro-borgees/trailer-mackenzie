import { describe, expect, it } from "vitest";
import { emailDoPagador, separarNome } from "./convidado";

describe("convidado", () => {
  it("usa o e-mail da conta; o dos metadados só vale para convidado", () => {
    expect(emailDoPagador({ email: "a@b.com", is_anonymous: false, user_metadata: {} })).toBe("a@b.com");
    expect(emailDoPagador({ email: undefined, is_anonymous: true, user_metadata: { email_contato: "c@d.com" } })).toBe("c@d.com");
    expect(emailDoPagador({ email: undefined, is_anonymous: false, user_metadata: { email_contato: "c@d.com" } })).toBe("");
  });
  it("separa nome e sobrenome", () => {
    expect(separarNome("  Ana  Maria Silva ")).toEqual({ nome: "Ana", sobrenome: "Maria Silva" });
    expect(separarNome("Ana")).toEqual({ nome: "Ana", sobrenome: "" });
  });
});
