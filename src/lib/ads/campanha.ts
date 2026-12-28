// Regras da campanha: o que o lojista escolhe, o que vai pra Meta e como ler o resultado. Puro.
import type { Totais } from "./metricas";

export const LIMITES = { diaMin: 6, diaMax: 500, diasMax: 30, raioMin: 1, raioMax: 80, idadeMin: 18, idadeMax: 65 };

export const OBJETIVOS = { pedidos: "Mais pedidos", visitas: "Visitas no cardápio", conhecer: "Ficar conhecido", whatsapp: "Pedidos no WhatsApp" } as const;
export const CANAIS = { ambos: "Instagram e Facebook", instagram: "Instagram", facebook: "Facebook" } as const;
export const FORMATOS = { feed: "Feed", stories: "Stories", reels: "Reels" } as const;
export const DIVULGA = { produto: "Um produto", promocao: "Uma promoção", cupom: "Um cupom", loja: "A loja", outro: "Outra coisa" } as const;
export const GENEROS = { todos: "Todos", mulheres: "Mulheres", homens: "Homens" } as const;

export type Objetivo = keyof typeof OBJETIVOS;
export type Canal = keyof typeof CANAIS;
export type Formato = keyof typeof FORMATOS;

export interface Interesse {
  id: string;
  name: string;
}

export interface Rascunho {
  nome: string;
  objetivo: Objetivo;
  idadeMin: number;
  idadeMax: number;
  genero: keyof typeof GENEROS;
  raioKm: number;
  interesses: Interesse[];
  divulga: keyof typeof DIVULGA;
  produtoId: string;
  promocaoId: string;
  cupomId: string;
  texto: string;
  midia: "foto" | "video";
  /** foto do anúncio; no vídeo, a capa */
  imagem: string;
  videoId: string;
  canais: Canal;
  formatos: Formato[];
  total: number;
  dias: number;
}

export const RASCUNHO: Rascunho = {
  nome: "", objetivo: "visitas", idadeMin: 18, idadeMax: 65, genero: "todos", raioKm: 3, interesses: [],
  divulga: "produto", produtoId: "", promocaoId: "", cupomId: "", texto: "", midia: "foto", imagem: "", videoId: "",
  canais: "ambos", formatos: ["feed", "stories", "reels"], total: 50, dias: 5,
};

const entre = (v: number, min: number, max: number) => Number.isFinite(v) && v >= min && v <= max;

/** O primeiro problema que impede publicar, e o passo (0 a 4) onde se resolve. */
export function erroNoPasso(r: Rascunho): { passo: number; texto: string } | null {
  const em = (passo: number, texto: string) => ({ passo, texto });
  if (!(r.objetivo in OBJETIVOS)) return em(0, "Escolha o objetivo.");
  if (!entre(r.raioKm, LIMITES.raioMin, LIMITES.raioMax)) return em(1, `A distância vai de ${LIMITES.raioMin} a ${LIMITES.raioMax} km.`);
  if (!entre(r.idadeMin, LIMITES.idadeMin, LIMITES.idadeMax) || !entre(r.idadeMax, r.idadeMin, LIMITES.idadeMax)) return em(1, `A idade vai de ${LIMITES.idadeMin} a ${LIMITES.idadeMax}.`);
  if (!(r.genero in GENEROS)) return em(1, "Escolha quem vai ver.");
  if (r.divulga === "cupom" && !r.cupomId) return em(2, "Escolha o cupom.");
  if (r.midia === "video" && !r.videoId) return em(2, "Envie o vídeo do anúncio.");
  if (!r.imagem) return em(2, "Escolha a foto do anúncio.");
  if (!r.texto.trim() || r.texto.length > 500) return em(2, "Escreva o texto do anúncio (até 500 letras).");
  if (!(r.canais in CANAIS) || !r.formatos.length || r.formatos.some((f) => !(f in FORMATOS))) return em(3, "Escolha onde o anúncio aparece.");
  // a Meta só aceita Stories do Facebook junto com o feed dele ou com os Stories do Instagram
  if (r.canais === "facebook" && r.formatos.includes("stories") && !r.formatos.includes("feed")) return em(3, "No Facebook, Stories precisa vir junto com o Feed.");
  if (!Number.isInteger(r.dias) || !entre(r.dias, 1, LIMITES.diasMax)) return em(4, `A duração vai de 1 a ${LIMITES.diasMax} dias.`);
  if (!entre(r.total, LIMITES.diaMin * r.dias, LIMITES.diaMax * r.dias)) return em(4, `Em ${r.dias} dias o investimento vai de R$ ${LIMITES.diaMin * r.dias} a R$ ${LIMITES.diaMax * r.dias}.`);
  if (!r.nome.trim() || r.nome.length > 80) return em(4, "Dê um nome à campanha (até 80 letras).");
  return null;
}

export const validarRascunho = (r: Rascunho) => erroNoPasso(r)?.texto ?? null;

export interface Aviso {
  texto: string;
  /** conserto de um toque */
  corrigir?: Partial<Rascunho>;
  botao?: string;
}

const PROMESSA = /gr[aá]tis|desconto|promo[cç][aã]o|\d\s*%|\boff\b|brinde/i;

/** Ponto de partida de cada cartão da primeira tela. */
export const MODELOS_PADRAO = {
  produto: { divulga: "produto", objetivo: "visitas", dias: 5, total: 50 },
  promocao: { divulga: "promocao", objetivo: "visitas", dias: 5, total: 50 },
  cupom: { divulga: "cupom", objetivo: "visitas", dias: 7, total: 70 },
  loja: { divulga: "loja", objetivo: "conhecer", dias: 7, total: 70 },
  whatsapp: { divulga: "produto", objetivo: "whatsapp", dias: 5, total: 50 },
} satisfies Record<string, Partial<Rascunho>>;

/** O que costuma dar errado, visto antes de gastar. */
export function avisos(r: Rascunho, c: { agora?: number; raioEntrega?: number | null; ofertaFim?: string | null; codigo?: string }): Aviso[] {
  const saida: Aviso[] = [];
  if (c.raioEntrega && r.raioKm > c.raioEntrega) {
    const km = Math.max(LIMITES.raioMin, Math.floor(c.raioEntrega));
    saida.push({ texto: `Você entrega até ${c.raioEntrega} km: quem está mais longe não consegue receber.`, corrigir: { raioKm: km }, botao: `Usar ${km} km` });
  }
  if (c.ofertaFim) {
    const resta = Math.floor((Date.parse(c.ofertaFim) - (c.agora ?? Date.now())) / 86_400_000);
    if (resta < r.dias) saida.push({ texto: "A oferta acaba antes do fim da campanha.", ...(resta >= 1 && { corrigir: { dias: resta }, botao: `Rodar ${resta} ${resta === 1 ? "dia" : "dias"}` }) });
  }
  if (r.dias > 1 && r.total / r.dias < 10) {
    const dias = Math.max(1, Math.floor(r.total / 10));
    saida.push({ texto: "Pouco dinheiro por dia: o anúncio quase não aparece.", corrigir: { dias }, botao: `Concentrar em ${dias} ${dias === 1 ? "dia" : "dias"}` });
  }
  if (r.idadeMax - r.idadeMin < 8 || (r.interesses.length > 0 && r.raioKm < 3))
    saida.push({ texto: "Pouca gente nesse público: o anúncio fica caro.", corrigir: { idadeMin: 18, idadeMax: 65, interesses: [] }, botao: "Abrir o público" });
  if (r.divulga === "cupom" && c.codigo && r.texto && !r.texto.toUpperCase().includes(c.codigo))
    saida.push({ texto: "O texto não diz o código do cupom.", corrigir: { texto: `${r.texto.trim()} Use o cupom ${c.codigo}.` }, botao: "Colocar o código" });
  if (r.divulga !== "cupom" && r.divulga !== "promocao" && PROMESSA.test(r.texto))
    saida.push({ texto: "O texto promete uma vantagem que você não cadastrou em cupom ou promoção." });
  return saida;
}

/** O total confirmado pelo lojista; campanhas antigas só têm diária e dias. */
export const totalDaCampanha = (c: { orcamento_dia: number | string; dias: number; config?: { total?: number } | null }) =>
  c.config?.total ?? (Math.round(Number(c.orcamento_dia) * 100) * c.dias) / 100;

export const publico = (r: Rascunho, loja: { lat: number; lng: number }) => ({
  geo_locations: { custom_locations: [{ latitude: loja.lat, longitude: loja.lng, radius: r.raioKm, distance_unit: "kilometer" }] },
  age_min: r.idadeMin,
  age_max: r.idadeMax,
  ...(r.genero !== "todos" && { genders: [r.genero === "homens" ? 1 : 2] }),
  ...(r.interesses.length && { flexible_spec: [{ interests: r.interesses.map(({ id, name }) => ({ id, name })) }] }),
  targeting_automation: { advantage_audience: 0 },
});

const FACEBOOK: Record<Formato, string> = { feed: "feed", stories: "story", reels: "facebook_reels" };
const INSTAGRAM: Record<Formato, string> = { feed: "stream", stories: "story", reels: "reels" };

export function posicionamentos(canais: Canal, formatos: Formato[]) {
  const facebook = canais !== "instagram";
  const instagram = canais !== "facebook";
  return {
    publisher_platforms: [...(facebook ? ["facebook"] : []), ...(instagram ? ["instagram"] : [])],
    ...(facebook && { facebook_positions: formatos.map((f) => FACEBOOK[f]) }),
    ...(instagram && { instagram_positions: formatos.map((f) => INSTAGRAM[f]) }),
    // stories no Facebook só existe no celular
    ...(facebook && formatos.includes("stories") && { device_platforms: ["mobile"] }),
  };
}

export const SITUACOES = { ativa: "Ativa", pausada: "Pausada", analise: "Em análise", reprovada: "Reprovada", encerrada: "Encerrada", problema: "Com problema" } as const;
export type Situacao = keyof typeof SITUACOES;

export function situacao({ campanha, anuncio, fim }: { campanha: string; anuncio?: string; fim?: string }, agora = Date.now()): Situacao {
  if (anuncio === "DISAPPROVED") return "reprovada";
  if (campanha === "WITH_ISSUES" || anuncio === "WITH_ISSUES") return "problema";
  if (campanha === "IN_PROCESS") return "analise";
  if (campanha !== "ACTIVE") return "pausada";
  if (fim && Date.parse(fim) <= agora) return "encerrada";
  if (anuncio === "PENDING_REVIEW" || anuncio === "IN_PROCESS") return "analise";
  return "ativa";
}

/** Leitura simples dos números; abaixo de 1.000 exibições qualquer conclusão é chute. */
export function dicas(t: Totais, objetivo?: Objetivo): string[] {
  if (t.exibicoes < 1000) return ["Ainda há poucos dados para avaliar."];
  const saida: string[] = [];
  if (t.cliques / t.exibicoes < 0.01) saida.push("Poucas pessoas clicam: teste outra foto ou outro texto.");
  // quem pede pelo WhatsApp ainda não é ligado ao anúncio
  if (objetivo !== "whatsapp" && t.cliques >= 30 && t.pedidos === 0) saida.push("Teve cliques e nenhum pedido: confira preço, taxa de entrega e se a loja está aberta no horário.");
  if (t.pedidos > 0 && t.vendas >= 3 * t.gasto) saida.push("Está vendendo bem: vale repetir com mais dias.");
  if (t.pedidos > 0 && t.vendas < t.gasto) saida.push("Vendeu menos do que gastou: teste outro produto ou uma distância menor.");
  return saida.length ? saida : ["Dentro do normal. Acompanhe por mais alguns dias."];
}

/** A resposta da IA é só um palpite: entra o que estiver nas opções, nos limites e for desta loja. */
export function aplicarSugestao(bruto: unknown, loja: { produtos: string[]; promocoes: string[]; temPixel: boolean; whatsapp?: boolean; cupons?: string[] }) {
  const s = (bruto && typeof bruto === "object" ? bruto : {}) as Record<string, unknown>;
  const rascunho: Partial<Rascunho> = {};
  const texto = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  const numero = (v: unknown, min: number, max: number) => (typeof v === "number" && entre(v, min, max) ? v : undefined);
  const opcao = <T extends string>(v: unknown, opcoes: Record<T, string>) => (typeof v === "string" && v in opcoes ? (v as T) : undefined);
  const limitar = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.min(LIMITES.idadeMax, Math.max(LIMITES.idadeMin, Math.round(v))) : undefined);

  rascunho.nome = texto(s.nome, 80);
  rascunho.texto = texto(s.texto, 500);
  const objetivo = opcao(s.objetivo, OBJETIVOS);
  rascunho.objetivo = (objetivo === "pedidos" && !loja.temPixel) || (objetivo === "whatsapp" && !loja.whatsapp) ? undefined : objetivo;
  rascunho.genero = opcao(s.genero, GENEROS);
  rascunho.idadeMin = limitar(s.idadeMin);
  rascunho.idadeMax = limitar(s.idadeMax);
  if (typeof s.cupomId === "string" && loja.cupons?.includes(s.cupomId)) Object.assign(rascunho, { cupomId: s.cupomId, divulga: "cupom" });
  else if (typeof s.promocaoId === "string" && loja.promocoes.includes(s.promocaoId)) Object.assign(rascunho, { promocaoId: s.promocaoId, divulga: "promocao" });
  else if (typeof s.produtoId === "string" && loja.produtos.includes(s.produtoId)) Object.assign(rascunho, { produtoId: s.produtoId, divulga: "produto" });
  rascunho.dias = numero(s.dias, 1, LIMITES.diasMax);
  rascunho.total = numero(s.total, LIMITES.diaMin, LIMITES.diaMax * LIMITES.diasMax);
  if (rascunho.total && rascunho.total < LIMITES.diaMin * (rascunho.dias ?? RASCUNHO.dias)) rascunho.total = undefined;
  if (!rascunho.total && rascunho.dias && LIMITES.diaMin * rascunho.dias > RASCUNHO.total) rascunho.total = LIMITES.diaMin * rascunho.dias;
  rascunho.raioKm = numero(s.raioKm, LIMITES.raioMin, LIMITES.raioMax);
  rascunho.canais = opcao(s.canais, CANAIS);
  const formatos = Array.isArray(s.formatos) ? s.formatos.filter((f): f is Formato => typeof f === "string" && f in FORMATOS) : [];
  rascunho.formatos = formatos.length ? formatos : undefined;

  for (const k of Object.keys(rascunho) as (keyof Rascunho)[]) if (rascunho[k] === undefined) delete rascunho[k];
  const interesses = Array.isArray(s.interesses) ? s.interesses.filter((v): v is string => typeof v === "string").slice(0, 3) : [];
  return { rascunho, interesses };
}

// lista que a IA recebe: quem tem foto primeiro (e marcado), porque anúncio de produto precisa dela
export function produtosParaIa<T extends { imagem_url: string | null }>(produtos: T[]) {
  return [...produtos]
    .sort((a, b) => Number(Boolean(b.imagem_url)) - Number(Boolean(a.imagem_url)))
    .slice(0, 60)
    .map(({ imagem_url, ...p }) => ({ ...p, temFoto: Boolean(imagem_url) }));
}

export const emDias = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;
