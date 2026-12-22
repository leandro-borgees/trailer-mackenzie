// Foto de produto/complemento no formato que o POST /image/upload do iFood aceita (base64; só jpg e png, até 5 MB). Puro.
import { ErroIfood } from "./config";

const MAXIMO = 5 * 1024 * 1024;

/** A URL da foto é gravável pelo lojista: o servidor só busca no Storage do projeto ou na CDN de fotos do iFood. */
export function urlDeImagemPermitida(url: string, supabaseUrl: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return false;
    if (u.hostname === "static-images.ifood.com.br") return true;
    return u.origin === new URL(supabaseUrl).origin && u.pathname.startsWith("/storage/v1/object/public/");
  } catch {
    return false;
  }
}

/** O tipo vem dos bytes, não do nome nem do cabeçalho. */
export function paraDataUri(bytes: Uint8Array, nome: string): string {
  if (bytes.length > MAXIMO) throw new ErroIfood(`A foto de "${nome}" passa de 5 MB (limite do iFood).`, 422);
  const png = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const jpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!png && !jpg) throw new ErroIfood(`A foto de "${nome}" precisa ser JPG ou PNG para ir ao iFood.`, 422);
  return `data:image/${png ? "png" : "jpeg"};base64,${Buffer.from(bytes).toString("base64")}`;
}
