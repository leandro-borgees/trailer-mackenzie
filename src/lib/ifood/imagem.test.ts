import { describe, expect, it } from "vitest";
import { paraDataUri, urlDeImagemPermitida } from "./imagem";

const base = "https://abc.supabase.co";

describe("foto para o iFood", () => {
  it("só busca no Storage do projeto ou na CDN do iFood", () => {
    expect(urlDeImagemPermitida(`${base}/storage/v1/object/public/produtos/a.jpg`, base)).toBe(true);
    expect(urlDeImagemPermitida("https://static-images.ifood.com.br/image/upload/x.png", base)).toBe(true);
    expect(urlDeImagemPermitida("https://outro.com/a.jpg", base)).toBe(false);
    expect(urlDeImagemPermitida("http://169.254.169.254/x", base)).toBe(false);
    expect(urlDeImagemPermitida(`${base}/rest/v1/pedidos`, base)).toBe(false);
  });

  it("reconhece jpg e png pelos bytes e recusa o resto", () => {
    expect(paraDataUri(new Uint8Array([0xff, 0xd8, 0xff, 0]), "x")).toMatch(/^data:image\/jpeg;base64,/);
    expect(paraDataUri(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), "x")).toMatch(/^data:image\/png;base64,/);
    expect(() => paraDataUri(new Uint8Array([0x52, 0x49, 0x46, 0x46]), "Bacon")).toThrow(/JPG ou PNG/);
    expect(() => paraDataUri(new Uint8Array(5 * 1024 * 1024 + 1), "x")).toThrow(/5 MB/);
  });
});
