import { describe, expect, it } from "vitest";
import { conviteSilenciado, detectarAmbiente, ehAndroid, eventoServe, manifestDoConvite } from "./instalacao";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";

describe("detectarAmbiente", () => {
  it("instalado vence tudo", () => expect(detectarAmbiente(IPHONE, true)).toBe("instalado"));
  it("iPhone no Safari e no Chrome", () => {
    expect(detectarAmbiente(IPHONE, false)).toBe("ios");
    expect(detectarAmbiente(IPHONE.replace("Version/18.0", "CriOS/130.0"), false)).toBe("ios");
  });
  it("navegador de dentro de outro app", () => {
    for (const marca of [" Instagram 350.0", " [FBAN/FBIOS]", " [FB_IAB/FB4A]"]) expect(detectarAmbiente(IPHONE + marca, false)).toBe("embutido");
    expect(detectarAmbiente(ANDROID.replace("Android 14)", "Android 14; wv)"), false)).toBe("embutido");
  });
  it("Android comum", () => expect(detectarAmbiente(ANDROID, false)).toBe("outro"));
  it("iPad se apresenta como Mac, mas tem toque", () => {
    const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
    expect(detectarAmbiente(IPAD, false, 5)).toBe("ios");
    expect(detectarAmbiente(IPAD, false, 0)).toBe("outro");
  });
});

describe("evento de instalação", () => {
  it("cada convite espera o seu manifest", () => {
    expect(manifestDoConvite("x")).toBe("/l/x/manifest.webmanifest");
    expect(manifestDoConvite("painel:x")).toBe("/l/x/manifest.webmanifest?app=painel");
  });
  it("evento de outra página não instala o app errado", () => {
    const painel = manifestDoConvite("painel:x");
    expect(eventoServe("https://teifood.com.br/l/x/manifest.webmanifest?app=painel", painel)).toBe(true);
    expect(eventoServe("https://teifood.com.br/manifest.json", painel)).toBe(false);
    expect(eventoServe("https://teifood.com.br/l/x/manifest.webmanifest", painel)).toBe(false);
    expect(eventoServe(null, painel)).toBe(false);
  });
});

describe("download só no Android", () => {
  it("vale pro Chrome e pro navegador do Instagram no Android", () => {
    expect(ehAndroid("Mozilla/5.0 (Linux; Android 10; K) Chrome/141.0 Mobile Safari/537.36")).toBe(true);
    expect(ehAndroid("Mozilla/5.0 (Linux; Android 14; wv) Instagram 300.0")).toBe(true);
  });
  it("não aparece no iPhone nem no computador", () => {
    expect(ehAndroid("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1")).toBe(false);
    expect(ehAndroid("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/141.0 Safari/537.36")).toBe(false);
  });
});

describe("conviteSilenciado", () => {
  it("fica quieto por 14 dias", () => {
    const dia = 86_400_000;
    expect(conviteSilenciado(null, 0)).toBe(false);
    expect(conviteSilenciado(0, 13 * dia)).toBe(true);
    expect(conviteSilenciado(0, 14 * dia)).toBe(false);
  });
});
