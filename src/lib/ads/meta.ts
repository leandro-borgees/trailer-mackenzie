// Anúncios na Meta (Marketing API). Tudo nasce PAUSADO; só o lojista ativa, confirmando o gasto. Só servidor.
import { posicionamentos, publico, type Objetivo, type Rascunho } from "./campanha";
const versao = () => process.env.WHATSAPP_GRAPH_VERSION || "v25.0";
export type Anuncio = Rascunho & { lat: number; lng: number; link: string; pixelId?: string; paginaId?: string };

const OBJETIVO_META = { pedidos: "OUTCOME_SALES", visitas: "OUTCOME_TRAFFIC", conhecer: "OUTCOME_AWARENESS", whatsapp: "OUTCOME_ENGAGEMENT" } as const;
const BUSCA = { pedidos: "OFFSITE_CONVERSIONS", visitas: "LINK_CLICKS", conhecer: "REACH", whatsapp: "CONVERSATIONS" } as const;

export const campanha = (nome: string, objetivo: Objetivo) => ({
  name: nome,
  objective: OBJETIVO_META[objetivo],
  status: "PAUSED",
  special_ad_categories: [] as string[],
  is_adset_budget_sharing_enabled: false,
});

// uma hora de folga: a Meta recusa fim a menos de 24 h do começo
const fim = (dias: number, agora = Date.now()) => new Date(agora + dias * 86_400_000 + 3_600_000).toISOString();

export const conjunto = (a: Anuncio, campanhaId: string, agora = Date.now()) => ({
  name: a.nome,
  campaign_id: campanhaId,
  status: "PAUSED",
  // orçamento total, não diário: é o teto de gasto que a Meta respeita mesmo pausando e reativando
  lifetime_budget: String(Math.round(a.total * 100)),
  end_time: fim(a.dias, agora),
  billing_event: "IMPRESSIONS",
  optimization_goal: BUSCA[a.objetivo],
  ...(a.objetivo === "pedidos" && { promoted_object: { pixel_id: a.pixelId, custom_event_type: "PURCHASE" } }),
  bid_strategy: "LOWEST_COST_WITHOUT_CAP",
  // no alcance a própria documentação da Meta manda a Página
  ...((a.objetivo === "whatsapp" || a.objetivo === "conhecer") && { promoted_object: { page_id: a.paginaId } }),
  ...(a.objetivo !== "conhecer" && { destination_type: a.objetivo === "whatsapp" ? "WHATSAPP" : "WEBSITE" }),
  targeting: { ...publico(a, a), ...posicionamentos(a.canais, a.formatos) },
});

interface Criativo {
  name: string;
  object_story_spec: { page_id: string; instagram_user_id?: string; link_data?: Record<string, unknown>; video_data?: Record<string, unknown> };
}

export function criativo(a: Anuncio, paginaId: string, instagramId?: string): Criativo {
  const zap = a.objetivo === "whatsapp";
  const link = zap ? "https://api.whatsapp.com/send" : a.link;
  const call_to_action = zap ? { type: "WHATSAPP_MESSAGE", value: { app_destination: "WHATSAPP" } } : { type: "ORDER_NOW", value: { link } };
  return {
    name: a.nome,
    object_story_spec: {
      page_id: paginaId,
      ...(instagramId && { instagram_user_id: instagramId }),
      ...(a.midia === "video"
        ? { video_data: { video_id: a.videoId, image_url: a.imagem, message: a.texto, call_to_action } }
        : { link_data: { link, message: a.texto, picture: a.imagem, call_to_action } }),
    },
  };
}

export class ErroAds extends Error {
  codigo?: number;
  constructor(mensagem: string, codigo?: number) {
    super(mensagem);
    this.codigo = codigo;
  }
}

/** 190: token vencido ou retirado pelo dono da conta. */
export const tokenMorto = (e: unknown) => e instanceof ErroAds && e.codigo === 190;

const contaDaMeta = (id: string) => `act_${id.replace(/\D/g, "")}`;

async function chamar<T>(token: string | null, caminho: string, corpo?: Record<string, unknown>, metodo?: string): Promise<T> {
  const body = corpo && new URLSearchParams(Object.entries(corpo).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  const r = await fetch(`https://graph.facebook.com/${versao()}/${caminho}`, {
    method: metodo ?? (body ? "POST" : "GET"),
    headers: token ? { authorization: `Bearer ${token}` } : undefined,
    body,
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await r.json().catch(() => null)) as (T & { error?: { code?: number; message?: string; error_user_msg?: string } }) | null;
  if (!r.ok || !json || json.error) throw new ErroAds(json?.error?.error_user_msg || json?.error?.message || `A Meta respondeu ${r.status}.`, json?.error?.code);
  return json;
}

/** O login devolve um token curto no navegador: confere que é do nosso app e troca por um de longa duração. */
export async function tokenLongo(curto: string, appId: string, segredo: string) {
  const conferido = await chamar<{ data?: { app_id?: string; is_valid?: boolean } }>(
    null,
    `debug_token?${new URLSearchParams({ input_token: curto, access_token: `${appId}|${segredo}` })}`,
  );
  if (!conferido.data?.is_valid || conferido.data.app_id !== appId) throw new ErroAds("A conexão não foi aceita. Tente de novo.");
  return chamar<{ access_token: string; expires_in?: number }>(
    null,
    `oauth/access_token?${new URLSearchParams({ client_id: appId, client_secret: segredo, grant_type: "fb_exchange_token", fb_exchange_token: curto })}`,
  );
}

export interface Ativo {
  id: string;
  name: string;
}

export async function listarAtivos(token: string): Promise<{ contas: Ativo[]; paginas: Ativo[] }> {
  const [contas, paginas] = await Promise.all([
    chamar<{ data?: Ativo[] }>(token, "me/adaccounts?fields=id,name&limit=100"),
    chamar<{ data?: Ativo[] }>(token, "me/accounts?fields=id,name&limit=100"),
  ]);
  return { contas: contas.data ?? [], paginas: paginas.data ?? [] };
}

export interface Criados {
  campanhaId: string;
  conjuntoId: string;
  anuncioId: string;
}

/** Cria campanha, conjunto e anúncio pausados. Se um passo falhar, apaga a campanha (leva o resto junto). */
export async function criarPausado(token: string, contaId: string, paginaId: string, a: Anuncio, instagramId?: string): Promise<Criados> {
  const conta = contaDaMeta(contaId);
  const { id: campanhaId } = await chamar<{ id: string }>(token, `${conta}/campaigns`, campanha(a.nome, a.objetivo));
  try {
    const { id: conjuntoId } = await chamar<{ id: string }>(token, `${conta}/adsets`, conjunto(a, campanhaId));
    const { id: criativoId } = await chamar<{ id: string }>(token, `${conta}/adcreatives`, { ...criativo(a, paginaId, instagramId) });
    const { id: anuncioId } = await chamar<{ id: string }>(token, `${conta}/ads`, { name: a.nome, adset_id: conjuntoId, creative: { creative_id: criativoId }, status: "PAUSED" });
    return { campanhaId, conjuntoId, anuncioId };
  } catch (e) {
    await chamar(token, campanhaId, undefined, "DELETE").catch(() => {});
    throw e;
  }
}

/**
 * Quem assina o anúncio no Instagram: a conta ligada à Página; sem ela, a identidade que a Meta cria a partir
 * da própria Página (mesmo nome e foto). Só devolve undefined quando a Meta não libera nenhuma das duas.
 */
export async function identidadeInstagram(token: string, paginaId: string): Promise<string | undefined> {
  const paginas = await chamar<{ data?: { id: string; access_token?: string }[] }>(token, "me/accounts?fields=id,access_token&limit=100");
  const daPagina = paginas.data?.find((p) => p.id === paginaId)?.access_token;
  if (!daPagina) return undefined;
  const ligada = await chamar<{ data?: { id: string }[] }>(daPagina, `${paginaId}/instagram_accounts?fields=id`).catch(() => null);
  if (ligada?.data?.[0]) return ligada.data[0].id;
  const criada = await chamar<{ data?: { id: string }[] }>(daPagina, `${paginaId}/page_backed_instagram_accounts`).catch(() => null);
  if (criada?.data?.[0]) return criada.data[0].id;
  return (await chamar<{ id?: string }>(daPagina, `${paginaId}/page_backed_instagram_accounts`, {}, "POST").catch(() => null))?.id;
}

/** A Meta busca o arquivo no endereço e processa depois: o anúncio só pode ser criado quando ficar pronto. */
export const enviarVideo = async (token: string, contaId: string, url: string) =>
  (await chamar<{ id: string }>(token, `${contaDaMeta(contaId)}/advideos`, { file_url: url })).id;

export async function situacaoVideo(token: string, videoId: string): Promise<"pronto" | "processando" | "erro"> {
  const r = await chamar<{ status?: { video_status?: string } }>(token, `${videoId}?fields=status`);
  const s = r.status?.video_status;
  return s === "ready" ? "pronto" : s === "error" ? "erro" : "processando";
}

export async function buscarInteresses(token: string, termo: string): Promise<{ id: string; name: string }[]> {
  const r = await chamar<{ data?: { id: string; name: string }[] }>(token, `search?${new URLSearchParams({ type: "adinterest", q: termo, limit: "8", locale: "pt_BR" })}`);
  return (r.data ?? []).map(({ id, name }) => ({ id, name }));
}

/** Ativar renova o fim; o teto continua sendo o orçamento total do conjunto. */
export async function ativar(token: string, c: Criados, dias: number): Promise<void> {
  await chamar(token, c.conjuntoId, { end_time: fim(dias), status: "ACTIVE" });
  await chamar(token, c.anuncioId, { status: "ACTIVE" });
  await chamar(token, c.campanhaId, { status: "ACTIVE" });
}

export const pausar = (token: string, campanhaId: string) => chamar(token, campanhaId, { status: "PAUSED" });

export interface DiaMeta {
  campaign_id: string;
  date_start: string;
  spend?: string;
  impressions?: string;
  inline_link_clicks?: string;
}

async function todasAsPaginas<T>(token: string, caminho: string, parametros: Record<string, string>): Promise<T[]> {
  const itens: T[] = [];
  let after = "";
  do {
    const q = new URLSearchParams({ ...parametros, limit: "500", ...(after && { after }) });
    const r = await chamar<{ data?: T[]; paging?: { cursors?: { after?: string }; next?: string } }>(token, `${caminho}?${q}`);
    itens.push(...(r.data ?? []));
    after = (r.paging?.next && r.paging.cursors?.after) || "";
  } while (after);
  return itens;
}

/**
 * Números dia a dia das campanhas, numa consulta só pela conta: a Meta limita as chamadas por hora,
 * e estourar o limite atrapalharia até o "Pausar". `ausentes` são as que a conta não tem mais.
 */
export async function porDia(token: string, contaId: string, campanhaIds: string[], desde: string, ate: string) {
  const vazio = { linhas: [] as DiaMeta[], ausentes: [] as string[], alcance: {} as Record<string, number>, estados: {} as Record<string, { campanha: string; anuncio?: string; fim?: string }> };
  if (!campanhaIds.length) return vazio;
  const conta = contaDaMeta(contaId);
  const filtro = { level: "campaign", time_range: JSON.stringify({ since: desde, until: ate }), filtering: JSON.stringify([{ field: "campaign.id", operator: "IN", value: campanhaIds }]) };
  const [campanhas, anuncios, conjuntos, linhas, unicos] = await Promise.all([
    todasAsPaginas<{ id: string; effective_status: string }>(token, `${conta}/campaigns`, { fields: "id,effective_status" }),
    todasAsPaginas<{ campaign_id: string; effective_status: string }>(token, `${conta}/ads`, { fields: "campaign_id,effective_status" }),
    todasAsPaginas<{ campaign_id: string; end_time?: string }>(token, `${conta}/adsets`, { fields: "campaign_id,end_time" }),
    todasAsPaginas<DiaMeta>(token, `${conta}/insights`, { ...filtro, fields: "campaign_id,spend,impressions,inline_link_clicks", time_increment: "1" }),
    // alcance são pessoas diferentes: somar os dias contaria a mesma pessoa várias vezes
    todasAsPaginas<{ campaign_id: string; reach?: string }>(token, `${conta}/insights`, { ...filtro, fields: "campaign_id,reach" }),
  ]);
  const porId = new Map(campanhas.map((c) => [c.id, c.effective_status]));
  const estados = Object.fromEntries(
    campanhaIds.filter((id) => porId.has(id)).map((id) => [id, { campanha: porId.get(id)!, anuncio: anuncios.find((a) => a.campaign_id === id)?.effective_status, fim: conjuntos.find((c) => c.campaign_id === id)?.end_time }]),
  );
  return { linhas, ausentes: campanhaIds.filter((id) => !porId.has(id)), alcance: Object.fromEntries(unicos.map((u) => [u.campaign_id, Number(u.reach ?? 0)])), estados };
}
