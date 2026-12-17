import { createHash, timingSafeEqual } from "node:crypto";

/** Confere o cabeçalho `didi-header-sign`: MD5 do corpo cru seguido do App Secret. */
export function assinaturaValida(corpoCru: string, assinatura: string | null, appSecret: string): boolean {
  if (!assinatura || !appSecret) return false;
  const esperada = Buffer.from(createHash("md5").update(corpoCru + appSecret, "utf8").digest("hex"));
  const recebida = Buffer.from(assinatura.trim().toLowerCase());
  return esperada.length === recebida.length && timingSafeEqual(esperada, recebida);
}
