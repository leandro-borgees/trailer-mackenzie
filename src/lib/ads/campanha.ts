// Regras da campanha: o que o lojista escolhe, o que vai pra Meta e como ler o resultado. Puro.
import type { Totais } from "./metricas";

export const LIMITES = { diaMin: 6, diaMax: 500, diasMax: 30, raioMin: 1, raioMax: 80, idadeMin: 18, idadeMax: 65 };

export const OBJETIVOS = { pedidos: "Mais pedidos", visitas: "Visitas no cardápio", conhecer: "Ficar conhecido", whatsapp: "Pedidos no WhatsApp" } as const;
export const CANAIS = { ambos: "Instagram e Facebook", instagram: "Instagram", facebook: "Facebook" } as const;
export const FORMATOS = { feed: "Feed", stories: "Stories", reels: "Reels" } as const;
export const DIVULGA = { produto: "Um produto", promocao: "Uma promoção", loja: "A loja", outro: "Outra coisa" } as const;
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
  divulga: "produto", produtoId: "", promocaoId: "", texto: "", midia: "foto", imagem: "", videoId: "",
  canais: "ambos", formatos: ["feed", "stories", "reels"], total: 50, dias: 5,
};

const entre = (v: number, min: number, max: number) => Number.isFinite(v) && v >= min && v <= max;

export function validarRascunho(r: Rascunho): string | null {
  if (!r.nome.trim() || r.nome.length > 80) return "Dê um nome à campanha (até 80 letras).";
  if (!(r.objetivo in OBJETIVOS)) return "Escolha o objetivo.";
  if (!Number.isInteger(r.dias) || !entre(r.dias, 1, LIMITES.diasMax)) return `A duração vai de 1 a ${LIMITES.diasMax} dias.`;
  if (!entre(r.total, LIMITES.diaMin * r.dias, LIMITES.diaMax * r.dias)) return `Em ${r.dias} dias o investimento vai de R$ ${LIMITES.diaMin * r.dias} a R$ ${LIMITES.diaMax * r.dias}.`;
  if (!entre(r.raioKm, LIMITES.raioMin, LIMITES.raioMax)) return `A distância vai de ${LIMITES.raioMin} a ${LIMITES.raioMax} km.`;
  if (!entre(r.idadeMin, LIMITES.idadeMin, LIMITES.idadeMax) || !entre(r.idadeMax, r.idadeMin, LIMITES.idadeMax)) return `A idade vai de ${LIMITES.idadeMin} a ${LIMITES.idadeMax}.`;
  if (!(r.genero in GENEROS)) return "Escolha quem vai ver.";
  if (!r.texto.trim() || r.texto.length > 500) return "Escreva o texto do anúncio (até 500 letras).";
  if (r.midia === "video" && !r.videoId) return "Envie o vídeo do anúncio.";
  if (!r.imagem) return "Escolha a foto do anúncio.";
  if (!(r.canais in CANAIS) || !r.formatos.length || r.formatos.some((f) => !(f in FORMATOS))) return "Escolha onde o anúncio aparece.";
  return null;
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
export function aplicarSugestao(bruto: unknown, loja: { produtos: string[]; promocoes: string[]; temPixel: boolean; whatsapp?: boolean }) {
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
  if (typeof s.promocaoId === "string" && loja.promocoes.includes(s.promocaoId)) Object.assign(rascunho, { promocaoId: s.promocaoId, divulga: "promocao" });
  else if (typeof s.produtoId === "string" && loja.produtos.includes(s.produtoId)) Object.assign(rascunho, { produtoId: s.produtoId, divulga: "produto" });
  rascunho.dias = numero(s.dias, 1, LIMITES.diasMax);
  rascunho.total = numero(s.total, LIMITES.diaMin, LIMITES.diaMax * LIMITES.diasMax);
  if (rascunho.total && rascunho.total < LIMITES.diaMin * (rascunho.dias ?? RASCUNHO.dias)) rascunho.total = undefined;
  rascunho.raioKm = numero(s.raioKm, LIMITES.raioMin, LIMITES.raioMax);
  rascunho.canais = opcao(s.canais, CANAIS);
  const formatos = Array.isArray(s.formatos) ? s.formatos.filter((f): f is Formato => typeof f === "string" && f in FORMATOS) : [];
  rascunho.formatos = formatos.length ? formatos : undefined;

  for (const k of Object.keys(rascunho) as (keyof Rascunho)[]) if (rascunho[k] === undefined) delete rascunho[k];
  const interesses = Array.isArray(s.interesses) ? s.interesses.filter((v): v is string => typeof v === "string").slice(0, 3) : [];
  return { rascunho, interesses };
}
