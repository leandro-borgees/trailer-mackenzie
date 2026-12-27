// Anúncios na Meta (Marketing API). Tudo nasce PAUSADO; só o lojista ativa, confirmando o gasto. Só servidor.
const versao = () => process.env.WHATSAPP_GRAPH_VERSION || "v25.0";
export const LIMITES = { diaMin: 6, diaMax: 500, diasMax: 30, raioMin: 1, raioMax: 80 };

export interface Anuncio {
  nome: string;
  texto: string;
  orcamentoDia: number;
  dias: number;
  raioKm: number;
  lat: number;
  lng: number;
  link: string;
  imagem: string;
  // com o Pixel da loja, a Meta procura quem compra em vez de quem só clica
  pixelId?: string;
}

export const totalMaximo = (a: { orcamentoDia: number; dias: number }) => Math.round(a.orcamentoDia * 100) * a.dias / 100;

export function validarAnuncio(a: Anuncio): string | null {
  if (!a.texto.trim() || a.texto.length > 500) return "Escreva o texto do anúncio (até 500 letras).";
  if (!(a.orcamentoDia >= LIMITES.diaMin && a.orcamentoDia <= LIMITES.diaMax)) return `O gasto por dia vai de R$ ${LIMITES.diaMin} a R$ ${LIMITES.diaMax}.`;
  if (!Number.isInteger(a.dias) || a.dias < 1 || a.dias > LIMITES.diasMax) return `A duração vai de 1 a ${LIMITES.diasMax} dias.`;
  if (!(a.raioKm >= LIMITES.raioMin && a.raioKm <= LIMITES.raioMax)) return `O raio vai de ${LIMITES.raioMin} a ${LIMITES.raioMax} km.`;
  return null;
}

export const campanha = (nome: string, pixelId?: string) => ({
  name: nome,
  objective: pixelId ? "OUTCOME_SALES" : "OUTCOME_TRAFFIC",
  status: "PAUSED",
  special_ad_categories: [] as string[],
  is_adset_budget_sharing_enabled: false,
});

// uma hora de folga: a Meta recusa fim a menos de 24 h do começo
const fim = (dias: number, agora = Date.now()) => new Date(agora + dias * 86_400_000 + 3_600_000).toISOString();

/** Sem posicionamentos escolhidos: a Meta distribui entre Facebook, Instagram e Reels. */
export const conjunto = (a: Anuncio, campanhaId: string, agora = Date.now()) => ({
  name: a.nome,
  campaign_id: campanhaId,
  status: "PAUSED",
  // orçamento total, não diário: é o teto de gasto que a Meta respeita mesmo pausando e reativando
  lifetime_budget: String(Math.round(totalMaximo(a) * 100)),
  end_time: fim(a.dias, agora),
  billing_event: "IMPRESSIONS",
  optimization_goal: a.pixelId ? "OFFSITE_CONVERSIONS" : "LINK_CLICKS",
  ...(a.pixelId && { promoted_object: { pixel_id: a.pixelId, custom_event_type: "PURCHASE" } }),
  bid_strategy: "LOWEST_COST_WITHOUT_CAP",
  destination_type: "WEBSITE",
  targeting: {
    geo_locations: { custom_locations: [{ latitude: a.lat, longitude: a.lng, radius: a.raioKm, distance_unit: "kilometer" }] },
    targeting_automation: { advantage_audience: 0 },
  },
});

export const criativo = (a: Anuncio, paginaId: string) => ({
  name: a.nome,
  object_story_spec: {
    page_id: paginaId,
    link_data: { link: a.link, message: a.texto, picture: a.imagem, call_to_action: { type: "ORDER_NOW", value: { link: a.link } } },
  },
});

export class ErroAds extends Error {
  codigo?: number;
  constructor(mensagem: string, codigo?: number) {
    super(mensagem);
    this.codigo = codigo;
  }
}

/** 190: token vencido ou retirado pelo dono da conta. */
export const tokenMorto = (e: unknown) => e instanceof ErroAds && e.codigo === 190;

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
export async function criarPausado(token: string, contaId: string, paginaId: string, a: Anuncio): Promise<Criados> {
  const conta = `act_${contaId.replace(/\D/g, "")}`;
  const { id: campanhaId } = await chamar<{ id: string }>(token, `${conta}/campaigns`, campanha(a.nome, a.pixelId));
  try {
    const { id: conjuntoId } = await chamar<{ id: string }>(token, `${conta}/adsets`, conjunto(a, campanhaId));
    const { id: criativoId } = await chamar<{ id: string }>(token, `${conta}/adcreatives`, criativo(a, paginaId));
    const { id: anuncioId } = await chamar<{ id: string }>(token, `${conta}/ads`, { name: a.nome, adset_id: conjuntoId, creative: { creative_id: criativoId }, status: "PAUSED" });
    return { campanhaId, conjuntoId, anuncioId };
  } catch (e) {
    await chamar(token, campanhaId, undefined, "DELETE").catch(() => {});
    throw e;
  }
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
export async function porDia(token: string, contaId: string, campanhaIds: string[], desde: string, ate: string): Promise<{ linhas: DiaMeta[]; ausentes: string[] }> {
  if (!campanhaIds.length) return { linhas: [], ausentes: [] };
  const conta = `act_${contaId.replace(/\D/g, "")}`;
  const [campanhas, linhas] = await Promise.all([
    todasAsPaginas<{ id: string }>(token, `${conta}/campaigns`, { fields: "id" }),
    todasAsPaginas<DiaMeta>(token, `${conta}/insights`, {
      level: "campaign",
      fields: "campaign_id,spend,impressions,inline_link_clicks",
      time_increment: "1",
      time_range: JSON.stringify({ since: desde, until: ate }),
      filtering: JSON.stringify([{ field: "campaign.id", operator: "IN", value: campanhaIds }]),
    }),
  ]);
  const existentes = new Set(campanhas.map((c) => c.id));
  return { linhas, ausentes: campanhaIds.filter((id) => !existentes.has(id)) };
}
