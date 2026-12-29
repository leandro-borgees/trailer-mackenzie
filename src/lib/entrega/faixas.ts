// Taxa de entrega por distância (puro: sem banco nem rede, roda no servidor e no client).
// Faixas guardadas em loja_config.faixas_entrega: [{ ate_km, taxa }]. Vale a PRIMEIRA faixa
// (em ordem crescente de km) cujo ate_km >= distância. Acima da última, ou do raio máximo, não entrega.

export interface FaixaEntrega {
  ate_km: number;
  taxa: number;
  /** pedido mínimo (itens, sem a taxa) só desta faixa; ausente = vale o mínimo geral da loja */
  pedido_minimo?: number;
  /** nome da região/bairro/condomínio desta faixa (ex.: "Condomínio Vale Verde"), só exibição */
  nome?: string;
  /** tempo estimado de entrega (minutos) só desta faixa; ausente = vale só o tempo de preparo */
  tempo_estimado_min?: number;
}

const arred2 = (n: number) => Math.round(n * 100) / 100;

/** Lê o jsonb do banco: descarta item inválido e ordena por km. */
export function normalizarFaixas(bruto: unknown): FaixaEntrega[] {
  if (!Array.isArray(bruto)) return [];
  return bruto
    .map((f) => ({
      ate_km: Number((f as FaixaEntrega)?.ate_km),
      taxa: Number((f as FaixaEntrega)?.taxa),
      min: (f as FaixaEntrega)?.pedido_minimo,
      nome: (f as FaixaEntrega)?.nome,
      tempo: (f as FaixaEntrega)?.tempo_estimado_min,
    }))
    .filter((f) => Number.isFinite(f.ate_km) && f.ate_km > 0 && Number.isFinite(f.taxa) && f.taxa >= 0)
    .map((f) => ({
      ate_km: arred2(f.ate_km),
      taxa: arred2(f.taxa),
      ...(typeof f.min === "number" && f.min >= 0 && f.min <= 10000 ? { pedido_minimo: arred2(f.min) } : {}),
      ...(typeof f.nome === "string" && f.nome.trim() ? { nome: f.nome.trim().slice(0, 60) } : {}),
      ...(typeof f.tempo === "number" && Number.isFinite(f.tempo) && f.tempo > 0 && f.tempo <= 999 ? { tempo_estimado_min: Math.round(f.tempo) } : {}),
    }))
    .sort((a, b) => a.ate_km - b.ate_km);
}

/** Erro de validação pra mostrar na tela do lojista, ou null. */
export function validarFaixas(faixas: FaixaEntrega[]): string | null {
  if (faixas.length === 0) return "Cadastre pelo menos uma faixa de distância.";
  const vistos = new Set<number>();
  for (const f of faixas) {
    if (!(f.ate_km > 0)) return "Cada faixa precisa de uma distância maior que zero.";
    if (!(f.taxa >= 0)) return "A taxa não pode ser negativa.";
    if (vistos.has(f.ate_km)) return `Há duas faixas até ${f.ate_km} km.`;
    vistos.add(f.ate_km);
  }
  return null;
}

/** A faixa que cobre a distância, com o limite de baixo, ou null. Mesma regra de `_entrega_faixa` no banco. */
export function faixaPorDistancia(faixas: FaixaEntrega[], km: number): (FaixaEntrega & { de_km: number }) | null {
  if (!(km >= 0)) return null;
  const lista = normalizarFaixas(faixas);
  const i = lista.findIndex((x) => x.ate_km >= km);
  return i < 0 ? null : { ...lista[i], de_km: i > 0 ? lista[i - 1].ate_km : 0 };
}

export const minimoDaFaixa = (faixa: FaixaEntrega | null, minimoGlobal: number): number => faixa?.pedido_minimo ?? minimoGlobal;

/** Taxa da entrega, ou null se a distância passa da última faixa / do raio máximo. */
export function taxaPorDistancia(faixas: FaixaEntrega[], km: number, raioMaxKm?: number | null): number | null {
  if (!(km >= 0)) return null;
  if (raioMaxKm != null && km > raioMaxKm) return null;
  const f = normalizarFaixas(faixas).find((x) => x.ate_km >= km);
  return f ? f.taxa : null;
}

/** Distância em linha reta (km) entre dois pontos, fórmula de Haversine. */
export function distanciaKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}
