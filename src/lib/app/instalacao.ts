// Regras do convite pra instalar o site como app. Puro, sem window.

export type Ambiente = "instalado" | "embutido" | "ios" | "outro";

const SILENCIO_MS = 14 * 86_400_000;

export function detectarAmbiente(userAgent: string, standalone: boolean, toques = 0): Ambiente {
  if (standalone) return "instalado";
  // navegador de dentro do Instagram/Facebook, ou webview do Android (WhatsApp): não instala
  if (/Instagram|FBAN|FBAV|FB_IAB|; wv\)/.test(userAgent)) return "embutido";
  // o Safari do iPad se apresenta como Mac; o que o entrega é a tela de toque
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && toques > 1)) return "ios";
  return "outro";
}

/** Manifest que o convite pretende instalar. `chave` = "<slug>" (cliente) ou "painel:<slug>". */
export function manifestDoConvite(chave: string): string {
  const [painel, slug] = chave.startsWith("painel:") ? [true, chave.slice("painel:".length)] : [false, chave];
  return `/l/${slug}/manifest.webmanifest${painel ? "?app=painel" : ""}`;
}

/** O evento de instalação vale pro manifest da página em que disparou, não pra tela atual. */
export function eventoServe(manifestDoEvento: string | null, esperado: string): boolean {
  if (!manifestDoEvento) return false;
  const url = new URL(manifestDoEvento, "http://x");
  return url.pathname + url.search === esperado;
}

/** O download do app só é oferecido no Android (decisão do dono; iPhone fica pra depois). */
export function ehAndroid(userAgent: string): boolean {
  return /Android/.test(userAgent);
}

export function conviteSilenciado(dispensadoEm: number | null, agora: number): boolean {
  return dispensadoEm !== null && agora - dispensadoEm < SILENCIO_MS;
}
