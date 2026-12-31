// Área de entrega PINTADA numa grade de células (igual ao editor do Portal do Parceiro do
// iFood), além das faixas por distância (faixas.ts). A grade é ancorada na localização da loja
// (loja_config.loja_lat/loja_lng); cada zona guarda o conjunto de células que o lojista pintou.
// A primeira zona ATIVA (na ordem salva) cuja grade contém a célula do endereço vale; sem zona
// que cubra o ponto, cai nas faixas por distância de sempre. Mesma regra em SQL: _entrega_zona()/
// _celula_do_ponto() (supabase/migrations-aplicadas/2027-01-36_zonas_entrega_grade.sql), pra nunca
// confiar só no client.
//
// Troca de formato (31/12/2026): antes a zona guardava `pontos` (polígono clique a clique); agora
// guarda `celulas` (grade). Nenhuma zona real de produção usava o formato antigo (não testado ainda
// com endereço de cliente de verdade), então a troca é direta, sem conversão.

/** Tamanho de cada célula da grade, em metros (pintura legível, perto do bairro/quarteirão real). */
export const TAMANHO_CELULA_M = 100;

const METROS_POR_GRAU_LAT = 111_320;

export interface ZonaEntrega {
  nome: string;
  /** células pintadas, cada uma como "linha,coluna" (grade ancorada na loja) */
  celulas: string[];
  taxa: number;
  pedido_minimo?: number;
  tempo_estimado_min?: number;
  ativa?: boolean;
  /** zona de exclusão: "não entrego aqui", vence qualquer outra zona/faixa, não cobra nada */
  exclusao?: boolean;
}

/** Resultado de zonaDoPonto quando o ponto cai numa zona de exclusão (prioridade sobre tudo). */
export interface ZonaExclusao {
  exclusao: true;
  nome: string;
}

const arred2 = (n: number) => Math.round(n * 100) / 100;

/** Metros por grau de longitude na latitude da loja (a grade "encolhe" ao se afastar do equador). */
function metrosPorGrauLng(latOrigemGraus: number): number {
  return METROS_POR_GRAU_LAT * Math.cos((latOrigemGraus * Math.PI) / 180);
}

/** Linha,coluna da célula que contém o ponto, numa grade ancorada em (latOrigem, lngOrigem). */
export function celulaDoPonto(latOrigem: number, lngOrigem: number, lat: number, lng: number, tamanhoM = TAMANHO_CELULA_M): [number, number] {
  const linha = Math.floor(((lat - latOrigem) * METROS_POR_GRAU_LAT) / tamanhoM);
  const coluna = Math.floor(((lng - lngOrigem) * metrosPorGrauLng(latOrigem)) / tamanhoM);
  return [linha, coluna];
}

export const chaveCelula = (linha: number, coluna: number) => `${linha},${coluna}`;

/** Centro (lat, lng) de uma célula "linha,coluna", pra desenhar o quadrado no mapa. */
export function limitesCelula(latOrigem: number, lngOrigem: number, chave: string, tamanhoM = TAMANHO_CELULA_M): { lat0: number; lng0: number; lat1: number; lng1: number } {
  const [linha, coluna] = chave.split(",").map(Number);
  const dLat = tamanhoM / METROS_POR_GRAU_LAT;
  const dLng = tamanhoM / metrosPorGrauLng(latOrigem);
  return { lat0: latOrigem + linha * dLat, lng0: lngOrigem + coluna * dLng, lat1: latOrigem + (linha + 1) * dLat, lng1: lngOrigem + (coluna + 1) * dLng };
}

export function normalizarZonas(bruto: unknown): ZonaEntrega[] {
  if (!Array.isArray(bruto)) return [];
  return bruto
    .map((z): ZonaEntrega | null => {
      if (!z || typeof z !== "object") return null;
      const o = z as Record<string, unknown>;
      const celulasBrutas = Array.isArray(o.celulas) ? o.celulas : [];
      const celulas = Array.from(
        new Set(celulasBrutas.filter((c): c is string => typeof c === "string" && /^-?\d+,-?\d+$/.test(c))),
      );
      const nome = typeof o.nome === "string" ? o.nome.trim().slice(0, 60) : "";
      const exclusao = o.exclusao === true;
      const taxa = exclusao ? 0 : Number(o.taxa);
      if (!nome || celulas.length < 1 || !Number.isFinite(taxa) || taxa < 0) return null;
      const zona: ZonaEntrega = { nome, celulas, taxa: arred2(taxa), ativa: o.ativa !== false };
      if (exclusao) zona.exclusao = true;
      if (typeof o.pedido_minimo === "number" && o.pedido_minimo >= 0 && o.pedido_minimo <= 10000) zona.pedido_minimo = arred2(o.pedido_minimo);
      if (typeof o.tempo_estimado_min === "number" && o.tempo_estimado_min > 0 && o.tempo_estimado_min <= 999) zona.tempo_estimado_min = Math.round(o.tempo_estimado_min);
      return zona;
    })
    .filter((z): z is ZonaEntrega => z !== null);
}

/** null = ok. Nome obrigatório e único, pelo menos 1 célula pintada, taxa válida, sem célula repetida entre zonas. */
export function validarZonas(zonas: ZonaEntrega[]): string | null {
  const vistos = new Set<string>();
  const celulasDeOutras = new Map<string, string>();
  for (const z of zonas) {
    if (!z.nome.trim()) return "Dê um nome a cada área (ex.: o nome do bairro).";
    if (z.celulas.length < 1) return `Pinte pelo menos uma célula na área "${z.nome}".`;
    if (!z.exclusao && !(z.taxa >= 0 && z.taxa <= 10000)) return `A taxa da área "${z.nome}" é inválida.`;
    const chave = z.nome.trim().toLowerCase();
    if (vistos.has(chave)) return `Há duas áreas chamadas "${z.nome}".`;
    vistos.add(chave);
    for (const c of z.celulas) {
      const dona = celulasDeOutras.get(c);
      if (dona && dona !== z.nome) return `A área "${z.nome}" e "${dona}" têm célula em comum — pinte por cima pra transferir.`;
      celulasDeOutras.set(c, z.nome);
    }
  }
  return null;
}

/**
 * A zona de exclusão (qualquer posição na lista, vence sempre) ou, senão, a primeira zona comum
 * ativa (na ordem da lista) cuja grade contém a célula do ponto; null se nada cobre o ponto.
 */
export function zonaDoPonto(
  zonas: ZonaEntrega[],
  origem: { lat: number; lng: number } | null,
  lat: number | null | undefined,
  lng: number | null | undefined,
): ZonaEntrega | ZonaExclusao | null {
  if (!origem || lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const [linha, coluna] = celulaDoPonto(origem.lat, origem.lng, lat, lng);
  const chave = chaveCelula(linha, coluna);
  for (const z of zonas) {
    if (z.ativa !== false && z.exclusao && z.celulas.includes(chave)) return { exclusao: true, nome: z.nome };
  }
  for (const z of zonas) {
    if (z.ativa !== false && !z.exclusao && z.celulas.includes(chave)) return z;
  }
  return null;
}

export function zonaEdicaoParaEntrega(zs: { nome: string; taxa: string; exclusao?: boolean; celulas: string[]; ativa: boolean }[]): ZonaEntrega[] {
  return zs.map((z) => ({ nome: z.nome, taxa: z.exclusao ? 0 : Number(z.taxa.replace(",", ".")) || 0, celulas: z.celulas, ativa: z.ativa, ...(z.exclusao && { exclusao: true }) }));
}

export interface ResumoCobertura {
  totalZonas: number;
  totalCelulas: number;
  /** área aproximada em km², pela contagem de células × tamanho da célula */
  areaKm2: number;
  taxaMenor: number | null;
  taxaMaior: number | null;
  avisos: string[];
}

/** Resumo de cobertura + avisos (não bloqueiam, só alertam) ao salvar as áreas. */
export function resumoCobertura(zonas: ZonaEntrega[], tamanhoM = TAMANHO_CELULA_M): ResumoCobertura {
  const ativas = zonas.filter((z) => z.ativa !== false);
  const totalCelulas = new Set(ativas.flatMap((z) => z.celulas)).size;
  const areaCelulaKm2 = (tamanhoM * tamanhoM) / 1_000_000;
  const comuns = ativas.filter((z) => !z.exclusao);
  const taxas = comuns.map((z) => z.taxa);
  const avisos: string[] = [];
  for (const z of comuns) {
    if (!(z.taxa > 0)) avisos.push(`A área "${z.nome}" está sem taxa (R$ 0).`);
    if (z.celulas.length === 1) avisos.push(`A área "${z.nome}" tem só 1 célula pintada — confira se não faltou pintar o resto.`);
  }
  return {
    totalZonas: comuns.length,
    totalCelulas,
    areaKm2: Math.round(totalCelulas * areaCelulaKm2 * 100) / 100,
    taxaMenor: taxas.length ? Math.min(...taxas) : null,
    taxaMaior: taxas.length ? Math.max(...taxas) : null,
    avisos,
  };
}
