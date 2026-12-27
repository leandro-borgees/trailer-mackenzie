import { describe, expect, it } from "vitest";
import { getRedirectUrl, getRewrittenUrl, unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import nextConfig from "../../next.config";

const destino = async (url: string) =>
  getRewrittenUrl(await unstable_getResponseFromNextConfig({ url, nextConfig }));

const redireciona = async (url: string) =>
  getRedirectUrl(await unstable_getResponseFromNextConfig({ url, nextConfig }));

describe("endereço antigo", () => {
  const antigo = "https://trailer-mackenzie.vercel.app";

  it("leva a raiz (QR codes impressos) para a loja no domínio novo", async () => {
    expect(await redireciona(`${antigo}/`)).toBe("https://teifood.com.br/l/trailer-do-erivan/cardapio");
  });

  it("leva as páginas para o mesmo caminho no domínio novo", async () => {
    for (const caminho of ["/l/trailer-do-erivan/cardapio", "/mesaviva", "/entregar/abc.def", "/l/loja-teste/gestao/pedidos?filtro=coleta"]) {
      expect(await redireciona(antigo + caminho)).toBe(`https://teifood.com.br${caminho}`);
    }
  });

  it("não mexe nas APIs nem no service worker", async () => {
    for (const caminho of ["/api/webhooks/mercadopago", "/api/webhooks/mercadopago/123", "/api/integracoes/mercadopago/callback?code=x", "/sw.js"]) {
      expect(await redireciona(antigo + caminho)).toBeNull();
    }
  });

  it("não redireciona o próprio domínio novo", async () => {
    expect(await redireciona("https://teifood.com.br/l/loja-teste/cardapio")).toBeNull();
  });
});

describe("raiz por domínio", () => {
  it("mostra o site de venda no domínio novo", async () => {
    expect(await destino("https://teifood.com.br/")).toBe("https://teifood.com.br/mesaviva");
    expect(await destino("https://www.teifood.com.br/")).toBe("https://www.teifood.com.br/mesaviva");
  });

  it("não mexe nas outras páginas do domínio novo", async () => {
    expect(await destino("https://teifood.com.br/l/loja-teste/cardapio")).toBeNull();
  });
});
