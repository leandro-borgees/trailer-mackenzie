import { describe, expect, it } from "vitest";
import { conviteSilenciado, detectarAmbiente } from "./instalacao";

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
});

describe("conviteSilenciado", () => {
  it("fica quieto por 14 dias", () => {
    const dia = 86_400_000;
    expect(conviteSilenciado(null, 0)).toBe(false);
    expect(conviteSilenciado(0, 13 * dia)).toBe(true);
    expect(conviteSilenciado(0, 14 * dia)).toBe(false);
  });
});
