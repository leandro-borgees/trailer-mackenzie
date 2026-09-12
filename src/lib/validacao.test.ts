import { describe, expect, it } from "vitest";
import { celularValido, emailValido, formatarCelular } from "./validacao";

describe("emailValido", () => {
  it("aceita e-mails com formato básico correto", () => {
    expect(emailValido("jose@email.com")).toBe(true);
    expect(emailValido("  jose@email.com  ")).toBe(true);
  });

  it("rejeita textos sem @ ou sem domínio", () => {
    expect(emailValido("jose")).toBe(false);
    expect(emailValido("jose@email")).toBe(false);
    expect(emailValido("jose@.com")).toBe(false);
    expect(emailValido("")).toBe(false);
  });
});

describe("formatarCelular", () => {
  it("formata celular de 11 dígitos com hífen antes dos 4 últimos", () => {
    expect(formatarCelular("11988887777")).toBe("(11) 98888-7777");
  });

  it("formata fixo de 10 dígitos", () => {
    expect(formatarCelular("1133334444")).toBe("(11) 3333-4444");
  });

  it("ignora caracteres não numéricos e limita a 11 dígitos", () => {
    expect(formatarCelular("(11) 98888-7777extra999")).toBe("(11) 98888-7777");
  });

  it("mantém parcial enquanto o usuário ainda está digitando", () => {
    expect(formatarCelular("1")).toBe("(1");
    expect(formatarCelular("11988")).toBe("(11) 988");
  });

  it("retorna vazio quando não há dígitos", () => {
    expect(formatarCelular("abc")).toBe("");
  });
});

describe("celularValido", () => {
  it("aceita 10 ou 11 dígitos", () => {
    expect(celularValido("(11) 98888-7777")).toBe(true);
    expect(celularValido("(11) 3333-4444")).toBe(true);
  });

  it("rejeita quantidade de dígitos diferente", () => {
    expect(celularValido("123")).toBe(false);
    expect(celularValido("")).toBe(false);
  });
});
