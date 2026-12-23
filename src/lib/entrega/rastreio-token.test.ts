import { beforeAll, describe, expect, it } from "vitest";
import { criarTokenCliente, criarTokenRastreio, lerTokenCliente, lerTokenRastreio } from "./rastreio-token";

beforeAll(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = "chave-de-teste";
});

describe("links de entrega", () => {
  it("o link do cliente não serve de entregador, nem o contrário", () => {
    expect(lerTokenCliente(criarTokenCliente("a"))).toBe("a");
    expect(lerTokenRastreio(criarTokenRastreio("a"))).toBe("a");
    expect(lerTokenRastreio(criarTokenCliente("a"))).toBeNull();
    expect(lerTokenCliente(criarTokenRastreio("a"))).toBeNull();
    expect(lerTokenCliente("lixo.lixo")).toBeNull();
  });
});
