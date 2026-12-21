import { describe, expect, it } from "vitest";
import { ErroIfood } from "./config";
import { traduzirErroIfood } from "./erros-catalogo";

const erro = (statusOrigem: number, detalhe?: ErroIfood["detalhe"]) => new ErroIfood(`O iFood respondeu com erro ${statusOrigem}.`, 502, statusOrigem, detalhe);

describe("traduzirErroIfood", () => {
  it("CONFLICT (409): explica o conflito e o que fazer", () => {
    const r = traduzirErroIfood(erro(409, { code: "CONFLICT" }), "o produto")!;
    expect(r.status).toBe(409);
    expect(r.mensagem).toMatch(/conflito/i);
  });
  it("NOT_FOUND (404): item sumiu do iFood, mandar reenviar", () => {
    const r = traduzirErroIfood(erro(404, { code: "NOT_FOUND" }), "o produto")!;
    expect(r.status).toBe(422);
    expect(r.mensagem).toMatch(/não encontrou/i);
    expect(r.mensagem).toMatch(/reenvie/i);
  });
  it("VALIDATION_ERROR (400): mostra o campo e o motivo que o iFood deu", () => {
    const bruto = JSON.stringify({ error: { code: "BadRequest", message: "FullItemDto is not valid", details: [{ code: "InvalidInput", field: "ItemContextModifierDto.status", message: "status must be one of the following values: AVAILABLE, UNAVAILABLE" }] } });
    const r = traduzirErroIfood(erro(400, { code: "BadRequest", message: "FullItemDto is not valid", bruto }), "o produto")!;
    expect(r.status).toBe(422);
    expect(r.mensagem).toContain("ItemContextModifierDto.status");
    expect(r.mensagem).toContain("AVAILABLE");
    expect(r.mensagem).not.toContain("{");
  });
  it("400 sem detalhe usa a mensagem do iFood", () => {
    expect(traduzirErroIfood(erro(400, { message: "price invalid" }), "o preço")!.mensagem).toContain("price invalid");
  });
  it("401/403: pedir para reconectar", () => {
    expect(traduzirErroIfood(erro(401), "x")!.mensagem).toMatch(/reconect/i);
    expect(traduzirErroIfood(erro(403), "x")!.mensagem).toMatch(/reconect|permiss/i);
  });
  it("429: aguardar; 5xx: tentar de novo", () => {
    expect(traduzirErroIfood(erro(429), "x")!.status).toBe(429);
    const r = traduzirErroIfood(erro(503), "x")!;
    expect(r.status).toBe(502);
    expect(r.mensagem).toMatch(/não respondeu/i);
  });
  it("erro nosso (sem origem) e erro desconhecido não são traduzidos", () => {
    expect(traduzirErroIfood(new ErroIfood("Nenhuma conta", 409), "x")).toBeNull();
    expect(traduzirErroIfood(new Error("boom"), "x")).toBeNull();
  });
  it("nunca devolve o corpo bruto inteiro", () => {
    const r = traduzirErroIfood(erro(400, { bruto: "x".repeat(600) }), "x")!;
    expect(r.mensagem.length).toBeLessThan(400);
  });
});
