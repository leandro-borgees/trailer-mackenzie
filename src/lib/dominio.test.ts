import { describe, expect, it } from "vitest";
import { getRedirectUrl, unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import nextConfig from "../../next.config";

const destino = async (url: string) =>
  getRedirectUrl(await unstable_getResponseFromNextConfig({ url, nextConfig }));

describe("raiz por domínio", () => {
  it("manda o domínio novo para o site de venda", async () => {
    expect(await destino("https://teifood.com.br/")).toBe("https://teifood.com.br/mesaviva");
    expect(await destino("https://www.teifood.com.br/")).toBe("https://www.teifood.com.br/mesaviva");
  });

  it("não mexe na raiz do endereço antigo", async () => {
    expect(await destino("https://trailer-mackenzie.vercel.app/")).toBeNull();
  });

  it("não mexe nas outras páginas do domínio novo", async () => {
    expect(await destino("https://teifood.com.br/l/loja-teste/cardapio")).toBeNull();
  });
});
