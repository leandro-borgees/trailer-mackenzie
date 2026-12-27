// Regras do convite pra instalar o site como app. Puro, sem window.

export type Ambiente = "instalado" | "embutido" | "ios" | "outro";

const SILENCIO_MS = 14 * 86_400_000;

export function detectarAmbiente(userAgent: string, standalone: boolean): Ambiente {
  if (standalone) return "instalado";
  // navegador de dentro do Instagram/Facebook, ou webview do Android (WhatsApp): não instala
  if (/Instagram|FBAN|FBAV|FB_IAB|; wv\)/.test(userAgent)) return "embutido";
  if (/iPhone|iPad|iPod/.test(userAgent)) return "ios";
  return "outro";
}

export function conviteSilenciado(dispensadoEm: number | null, agora: number): boolean {
  return dispensadoEm !== null && agora - dispensadoEm < SILENCIO_MS;
}
