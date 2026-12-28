import { afterEach, describe, expect, it, vi } from "vitest";
import { RASCUNHO } from "./campanha";
import { campanha, conjunto, criativo, porDia, tokenLongo } from "./meta";

const base = { ...RASCUNHO, nome: "X-burger", texto: "Peça agora", imagem: "https://x.co/a.jpg", lat: -23.5, lng: -46.7, link: "https://teifood.com.br/l/a/cardapio" };

describe("anúncio na Meta", () => {
  it("o total confirmado é o teto do conjunto, mesmo pausando e reativando", () => {
    const p = conjunto({ ...base, total: 100, dias: 7 }, "123", 0);
    expect(p.lifetime_budget).toBe("10000");
    expect("daily_budget" in p).toBe(false);
    expect(p.end_time).toBe(new Date(7 * 86_400_000 + 3_600_000).toISOString());
  });
  it("nasce pausado, com o público e os lugares escolhidos", () => {
    const p = conjunto({ ...base, canais: "instagram", formatos: ["reels"] }, "123");
    expect(p.status).toBe("PAUSED");
    expect(p.targeting.geo_locations.custom_locations[0]).toEqual({ latitude: -23.5, longitude: -46.7, radius: 3, distance_unit: "kilometer" });
    expect(p.targeting).toMatchObject({ publisher_platforms: ["instagram"], instagram_positions: ["reels"] });
  });
  it("cada objetivo pede uma coisa à Meta", () => {
    expect([campanha("x", "visitas").objective, conjunto(base, "1").optimization_goal]).toEqual(["OUTCOME_TRAFFIC", "LINK_CLICKS"]);
    const vende = conjunto({ ...base, objetivo: "pedidos", pixelId: "999" }, "1");
    expect(campanha("x", "pedidos").objective).toBe("OUTCOME_SALES");
    expect(vende.optimization_goal).toBe("OFFSITE_CONVERSIONS");
    expect(vende.promoted_object).toEqual({ pixel_id: "999", custom_event_type: "PURCHASE" });
    const marca = conjunto({ ...base, objetivo: "conhecer", paginaId: "pg1" }, "1");
    expect(campanha("x", "conhecer").objective).toBe("OUTCOME_AWARENESS");
    expect(marca.optimization_goal).toBe("REACH");
    expect("destination_type" in marca).toBe(false);
    expect(marca.promoted_object).toEqual({ page_id: "pg1" });
  });
  it("foto e vídeo levam ao cardápio, com o Instagram quando houver", () => {
    const foto = criativo(base, "pg1").object_story_spec;
    expect(foto.link_data).toMatchObject({ link: base.link, picture: base.imagem, message: "Peça agora" });
    expect("instagram_user_id" in foto).toBe(false);
    const video = criativo({ ...base, midia: "video", videoId: "77" }, "pg1", "ig9").object_story_spec;
    expect(video.instagram_user_id).toBe("ig9");
    expect(video.video_data).toMatchObject({ video_id: "77", image_url: base.imagem, message: "Peça agora", call_to_action: { type: "ORDER_NOW", value: { link: base.link } } });
    expect("link_data" in video).toBe(false);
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

describe("números por dia", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uma consulta pela conta, seguindo as páginas, com situação e alcance", async () => {
    const chamadas: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      chamadas.push(url);
      if (url.includes("/campaigns")) return Response.json({ data: [{ id: "1", effective_status: "ACTIVE" }] });
      if (url.includes("/adsets")) return Response.json({ data: [{ campaign_id: "1", end_time: "2026-12-30" }] });
      if (url.includes("/ads?")) return Response.json({ data: [{ campaign_id: "1", effective_status: "PENDING_REVIEW" }] });
      if (!url.includes("time_increment")) return Response.json({ data: [{ campaign_id: "1", reach: "300" }] });
      return Response.json(url.includes("after=p2") ? { data: [{ campaign_id: "1", date_start: "2026-12-02" }] } : { data: [{ campaign_id: "1", date_start: "2026-12-01" }], paging: { cursors: { after: "p2" }, next: "x" } });
    }));
    const r = await porDia("t", "act_9", ["1", "2"], "2026-12-01", "2026-12-02");
    expect(r.linhas.map((l) => l.date_start)).toEqual(["2026-12-01", "2026-12-02"]);
    expect(r.ausentes).toEqual(["2"]);
    expect(r.alcance).toEqual({ "1": 300 });
    expect(r.estados).toEqual({ "1": { campanha: "ACTIVE", anuncio: "PENDING_REVIEW", fim: "2026-12-30" } });
    expect(chamadas).toHaveLength(6);
    expect(chamadas.every((u) => u.includes("/act_9/"))).toBe(true);
  });
  it("sem campanha não chama a Meta", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect((await porDia("t", "9", [], "2026-12-01", "2026-12-02")).linhas).toEqual([]);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("anúncio para o WhatsApp", () => {
  const a = { ...RASCUNHO, objetivo: "whatsapp" as const, nome: "x", texto: "Chama", imagem: "https://x.co/a.jpg", lat: 1, lng: 2, link: "https://teifood.com.br/l/a/cardapio", paginaId: "pg1" };
  it("pede conversas na Página e abre o WhatsApp", () => {
    expect(campanha("x", "whatsapp").objective).toBe("OUTCOME_ENGAGEMENT");
    const c = conjunto(a, "1");
    expect(c).toMatchObject({ destination_type: "WHATSAPP", optimization_goal: "CONVERSATIONS", promoted_object: { page_id: "pg1" } });
    const link = criativo(a, "pg1").object_story_spec.link_data;
    expect(link).toMatchObject({ link: "https://api.whatsapp.com/send", call_to_action: { type: "WHATSAPP_MESSAGE", value: { app_destination: "WHATSAPP" } } });
  });
});
