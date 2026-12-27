import { afterEach, describe, expect, it, vi } from "vitest";
import { campanha, conjunto, criativo, tokenLongo, validarAnuncio, totalMaximo } from "./meta";

const base = { nome: "X-burger", texto: "Peça agora", orcamentoDia: 10, dias: 5, raioKm: 3, lat: -23.5, lng: -46.7, link: "https://teifood.com.br/l/a/cardapio", imagem: "https://x.co/a.jpg" };

describe("anúncio na Meta", () => {
  it("recusa gasto fora do limite", () => {
    expect(validarAnuncio(base)).toBeNull();
    expect(validarAnuncio({ ...base, orcamentoDia: 1 })).toContain("R$");
    expect(validarAnuncio({ ...base, orcamentoDia: 5000 })).toContain("R$");
    expect(validarAnuncio({ ...base, dias: 0 })).toContain("dias");
    expect(validarAnuncio({ ...base, raioKm: 200 })).toContain("km");
    expect(validarAnuncio({ ...base, texto: " " })).toContain("texto");
    expect(totalMaximo(base)).toBe(50);
  });
  it("o total é o teto do conjunto, mesmo pausando e reativando", () => {
    const p = conjunto(base, "123", 0);
    expect(p.lifetime_budget).toBe("5000");
    expect("daily_budget" in p).toBe(false);
    expect(p.end_time).toBe(new Date(5 * 86_400_000 + 3_600_000).toISOString());
  });
  it("conjunto nasce pausado, em centavos, só perto da loja", () => {
    const p = conjunto(base, "123");
    expect(p.status).toBe("PAUSED");
    expect(p.targeting.geo_locations.custom_locations[0]).toEqual({ latitude: -23.5, longitude: -46.7, radius: 3, distance_unit: "kilometer" });
  });
  it("criativo leva ao cardápio da loja", () => {
    const c = criativo(base, "pg1");
    expect(c.object_story_spec.page_id).toBe("pg1");
    expect(c.object_story_spec.link_data.link).toBe(base.link);
  });
});

describe("token do login", () => {
  afterEach(() => vi.unstubAllGlobals());
  const meta = (appId: string) =>
    vi.fn(async (url: string) => Response.json(url.includes("debug_token") ? { data: { app_id: appId, is_valid: true } } : { access_token: "longo", expires_in: 100 }));

  it("troca por um de longa duração", async () => {
    vi.stubGlobal("fetch", meta("1"));
    expect((await tokenLongo("curto", "1", "s")).access_token).toBe("longo");
  });
  it("recusa token de outro app", async () => {
    vi.stubGlobal("fetch", meta("2"));
    await expect(tokenLongo("curto", "1", "s")).rejects.toThrow();
  });
});

describe("anúncio que procura pedidos", () => {
  it("sem Pixel procura cliques no cardápio", () => {
    expect(campanha("x").objective).toBe("OUTCOME_TRAFFIC");
    expect(conjunto(base, "1").optimization_goal).toBe("LINK_CLICKS");
    expect("promoted_object" in conjunto(base, "1")).toBe(false);
  });
  it("com Pixel procura quem compra", () => {
    const p = conjunto({ ...base, pixelId: "999" }, "1");
    expect(campanha("x", "999").objective).toBe("OUTCOME_SALES");
    expect(p.optimization_goal).toBe("OFFSITE_CONVERSIONS");
    expect(p.promoted_object).toEqual({ pixel_id: "999", custom_event_type: "PURCHASE" });
  });
});
