import { describe, expect, it } from "vitest";
import {
  avisoDeOrder, criarState, desafioS256, gerarVerifier, lerOrderAprovada, lerState, lerTokens, podeReceber, precisaRenovar,
  tabelaAusente, urlAutorizacao, valorConfere, REDIRECT_URI,
} from "./mp-oauth";

const PEDIDO = "11111111-2222-4333-8444-555555555555";

describe("PKCE e state", () => {
  it("S256 igual ao vetor da RFC 7636", () => {
    expect(desafioS256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    expect(gerarVerifier()).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
  });
  it("aceita só state íntegro e no prazo", () => {
    const s = criarState({ n: "n", l: "loja", u: "adm", exp: 1000 }, "seg");
    expect(lerState(s, "seg", 999)?.l).toBe("loja");
    expect(lerState(s, "seg", 1000)).toBeNull();
    expect(lerState(s, "outro", 999)).toBeNull();
    expect(lerState("x" + s, "seg", 999)).toBeNull();
    expect(lerState(null, "seg")).toBeNull();
  });
  it("monta a URL com S256 e a redirect fixa", () => {
    const u = new URL(urlAutorizacao("123", "st", "v".repeat(43)));
    expect(u.origin + u.pathname).toBe("https://auth.mercadopago.com/authorization");
    expect(u.searchParams.get("redirect_uri")).toBe(REDIRECT_URI);
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("code_challenge")).toBe(desafioS256("v".repeat(43)));
  });
});

describe("tokens e escolha da credencial", () => {
  it("exige refresh token", () => {
    expect(lerTokens({ access_token: "a", expires_in: 10 })).toBeNull();
    expect(lerTokens({ access_token: "a", refresh_token: "r", expires_in: 10, user_id: 7 }, 0)).toMatchObject({
      userId: "7", publicKey: null, expiraEm: "1970-01-01T00:00:10.000Z",
    });
  });
  it("só tabela ausente vale como não conectada", () => {
    expect(tabelaAusente({ code: "42P01" })).toBe(true);
    expect(tabelaAusente({ code: "PGRST205" })).toBe(true);
    expect(tabelaAusente({ code: "57014" })).toBe(false);
    expect(tabelaAusente(null)).toBe(false);
  });
  it("loja com token colado segue a regra antiga", () => {
    const base = { publicKey: "pk", accessToken: "t", conexao: null, webhookSecretApp: "app" };
    expect(podeReceber({ ...base, webhookSecretLoja: "s" })).toBe(true);
    expect(podeReceber({ ...base, webhookSecretLoja: null })).toBe(false);
  });
  it("loja conectada não usa segredo próprio e recusa par misturado", () => {
    const base = { publicKey: "pk", accessToken: "t", webhookSecretLoja: null, conexao: { publicKey: "pk" }, webhookSecretApp: "app" };
    expect(podeReceber(base)).toBe(true);
    expect(podeReceber({ ...base, publicKey: "outra" })).toBe(false);
    expect(podeReceber({ ...base, webhookSecretApp: undefined })).toBe(false);
    expect(podeReceber({ ...base, accessToken: null })).toBe(false);
  });
  it("renova dentro da folga", () => {
    expect(precisaRenovar(new Date(100).toISOString(), 50, 60)).toBe(true);
    expect(precisaRenovar(new Date(100).toISOString(), 30, 60)).toBe(false);
  });
});

describe("order consultada na API", () => {
  it("só trata avisos de order", () => {
    expect(avisoDeOrder({ type: "order" })).toBe(true);
    expect(avisoDeOrder({ action: "order.processed" })).toBe(true);
    expect(avisoDeOrder({ type: "payment", action: "payment.created" })).toBe(false);
  });
  const order = { id: "ORD1", status: "processed", status_detail: "accredited", external_reference: PEDIDO, total_amount: "10.30" };
  it("aprovada devolve pedido e valor", () => {
    expect(lerOrderAprovada(order, "ord1")).toEqual({ pedidoId: PEDIDO, totalCentavos: 1030 });
    expect(valorConfere(1030, "10.30")).toBe(true);
    expect(valorConfere(1030, 10.31)).toBe(false);
  });
  it("recusa outra order, não paga, estornada ou sem referência", () => {
    expect(lerOrderAprovada(order, "ORD2")).toBeNull();
    expect(lerOrderAprovada({ ...order, status: "action_required" }, "ORD1")).toBeNull();
    expect(lerOrderAprovada({ ...order, status_detail: "partially_refunded" }, "ORD1")).toBeNull();
    expect(lerOrderAprovada({ ...order, external_reference: "x" }, "ORD1")).toBeNull();
    expect(lerOrderAprovada(null, "ORD1")).toBeNull();
  });
});
