// Meta Cloud API, portado do Pulso (app-agendamentos). Mesmo app da Meta do Depox/Pulso; só servidor.
// O webhook deste sistema é por NÚMERO (override), sem tocar no do app nem no da WABA.
import { createHmac, timingSafeEqual } from "node:crypto";

const VERSAO = () => process.env.WHATSAPP_GRAPH_VERSION || "v25.0";
const graph = (caminho: string) => `https://graph.facebook.com/${VERSAO()}/${caminho}`;

export function assinaturaValida(corpoCru: string, cabecalho: string | null): boolean {
  const segredo = process.env.WHATSAPP_APP_SECRET;
  if (!segredo || !cabecalho?.startsWith("sha256=")) return false;
  const esperado = createHmac("sha256", segredo).update(corpoCru).digest();
  const recebido = Buffer.from(cabecalho.slice(7), "hex");
  return recebido.length === esperado.length && timingSafeEqual(recebido, esperado);
}

export class ErroMeta extends Error {
  /** true: não dá pra saber se a Meta executou (timeout, rede ou 5xx) */
  incerto: boolean;
  constructor(mensagem: string, incerto = false) {
    super(mensagem);
    this.incerto = incerto;
  }
}

async function chamar<T>(token: string | null, url: string, init: RequestInit = {}, ms = 15_000): Promise<T> {
  let r: Response;
  try {
    r = await fetch(url, {
      ...init,
      headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(init.body ? { "Content-Type": "application/json" } : {}) },
      signal: AbortSignal.timeout(ms),
    });
  } catch (e) {
    throw new ErroMeta(`Meta sem resposta: ${e instanceof Error ? e.message : e}`, true);
  }
  const json = (await r.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  if (!r.ok || !json) throw new ErroMeta(json?.error?.message ?? `Meta respondeu ${r.status}`, r.status >= 500 || r.ok);
  return json;
}

const post = (corpo: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(corpo) });
const id = encodeURIComponent;

export interface Numero {
  phoneNumberId: string;
  accessToken: string;
}

/** Texto livre: só vale até 24 h depois da última mensagem do cliente. Devolve o wamid. */
export async function enviarTexto(n: Numero, para: string, texto: string): Promise<string> {
  const r = await chamar<{ messages?: { id?: string }[] }>(
    n.accessToken,
    graph(`${id(n.phoneNumberId)}/messages`),
    post({ messaging_product: "whatsapp", recipient_type: "individual", to: para, type: "text", text: { body: texto.slice(0, 4096), preview_url: false } }),
  );
  const wamid = r.messages?.[0]?.id;
  if (!wamid) throw new ErroMeta("Meta não devolveu o id da mensagem", true);
  return wamid;
}

/** "digitando…": só enfeite, nunca lança. */
export async function marcarLidaDigitando(n: Numero, wamid: string): Promise<void> {
  await chamar(
    n.accessToken,
    graph(`${id(n.phoneNumberId)}/messages`),
    post({ messaging_product: "whatsapp", status: "read", message_id: wamid, typing_indicator: { type: "text" } }),
    5_000,
  ).catch(() => {});
}

const MAX_MIDIA = 10 * 1024 * 1024;

export async function baixarMidia(token: string, midiaId: string): Promise<{ bytes: ArrayBuffer; mime: string }> {
  const info = await chamar<{ url?: string; mime_type?: string; file_size?: number }>(token, graph(id(midiaId)), {}, 10_000);
  if (!info.url?.startsWith("https://")) throw new ErroMeta("Meta não devolveu a URL da mídia");
  if ((info.file_size ?? 0) > MAX_MIDIA) throw new ErroMeta("Mídia grande demais");
  const arquivo = await fetch(info.url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
  if (!arquivo.ok) throw new ErroMeta(`Download da mídia falhou (${arquivo.status})`);
  return { bytes: await arquivo.arrayBuffer(), mime: (info.mime_type ?? "audio/ogg").split(";")[0] };
}

// ---- Embedded Signup v4 ----

export async function trocarCodigoPorToken(code: string): Promise<string> {
  const appId = process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID;
  const segredo = process.env.WHATSAPP_APP_SECRET;
  if (!appId || !segredo) throw new ErroMeta("App da Meta não configurado.");
  const q = new URLSearchParams({ client_id: appId, client_secret: segredo, code });
  const r = await chamar<{ access_token?: string }>(null, graph(`oauth/access_token?${q}`));
  if (!r.access_token) throw new ErroMeta("Meta não devolveu o token");
  return r.access_token;
}

export async function listarNumeros(token: string, wabaId: string) {
  const r = await chamar<{ data?: { id: string; display_phone_number?: string }[] }>(token, graph(`${id(wabaId)}/phone_numbers?fields=id,display_phone_number`));
  return r.data ?? [];
}

/**
 * Assina o app na WABA só se ainda não estiver: um POST sem corpo APAGA o override de webhook da WABA,
 * que pode ser de outro sistema.
 */
export async function garantirAssinaturaDaWaba(token: string, wabaId: string): Promise<void> {
  const url = graph(`${id(wabaId)}/subscribed_apps`);
  const atual = await chamar<{ data?: { whatsapp_business_api_data?: { id?: string } }[] }>(token, url);
  const appId = process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID;
  if ((atual.data ?? []).some((a) => a.whatsapp_business_api_data?.id === appId)) return;
  await chamar(token, url, { method: "POST" });
}

/** Override de webhook já existente no número (de qualquer sistema), ou null. */
export async function webhookDoNumero(n: Numero): Promise<string | null> {
  const r = await chamar<{ webhook_configuration?: { phone_number?: string } }>(n.accessToken, graph(`${id(n.phoneNumberId)}?fields=webhook_configuration`));
  return r.webhook_configuration?.phone_number ?? null;
}

/** url "" remove o override. A Meta chama o GET de verificação na hora. */
export async function definirWebhookDoNumero(n: Numero, url: string): Promise<void> {
  await chamar(
    n.accessToken,
    graph(id(n.phoneNumberId)),
    post({ webhook_configuration: url ? { override_callback_uri: url, verify_token: process.env.WHATSAPP_VERIFY_TOKEN } : { override_callback_uri: "" } }),
  );
}

export async function registrarNumero(n: Numero, pin: string): Promise<void> {
  await chamar(n.accessToken, graph(`${id(n.phoneNumberId)}/register`), post({ messaging_product: "whatsapp", pin }));
}
