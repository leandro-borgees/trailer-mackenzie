// Área de entrega desenhada no mapa (polígono), além das faixas por distância (faixas.ts).
// A primeira zona ATIVA (na ordem salva) cujo polígono contém o endereço vale; sem zona que cubra
// o ponto, cai nas faixas por distância de sempre. Mesma regra em SQL: _entrega_zona()/_ponto_em_poligono()
// (supabase/migrations-aplicadas/2027-01-35_zonas_entrega.sql), pra nunca confiar só no client.

export interface ZonaEntrega {
  nome: string;
  /** vértices do polígono, pelo menos 3, em [lat, lng] */
  pontos: [number, number][];
  taxa: number;
  pedido_minimo?: number;
  tempo_estimado_min?: number;
  ativa?: boolean;
}

const arred2 = (n: number) => Math.round(n * 100) / 100;

export function normalizarZonas(bruto: unknown): ZonaEntrega[] {
  if (!Array.isArray(bruto)) return [];
  return bruto
    .map((z): ZonaEntrega | null => {
      if (!z || typeof z !== "object") return null;
      const o = z as Record<string, unknown>;
      const pontosBrutos = Array.isArray(o.pontos) ? o.pontos : [];
      const pontos = pontosBrutos
        .map((p): [number, number] | null => {
          if (!Array.isArray(p) || p.length !== 2) return null;
          const lat = Number(p[0]);
          const lng = Number(p[1]);
          return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
        })
        .filter((p): p is [number, number] => p !== null);
      const nome = typeof o.nome === "string" ? o.nome.trim().slice(0, 60) : "";
      const taxa = Number(o.taxa);
      if (!nome || pontos.length < 3 || !Number.isFinite(taxa) || taxa < 0) return null;
      const zona: ZonaEntrega = { nome, pontos, taxa: arred2(taxa), ativa: o.ativa !== false };
      if (typeof o.pedido_minimo === "number" && o.pedido_minimo >= 0 && o.pedido_minimo <= 10000) zona.pedido_minimo = arred2(o.pedido_minimo);
      if (typeof o.tempo_estimado_min === "number" && o.tempo_estimado_min > 0 && o.tempo_estimado_min <= 999) zona.tempo_estimado_min = Math.round(o.tempo_estimado_min);
      return zona;
    })
    .filter((z): z is ZonaEntrega => z !== null);
}

/** null = ok. Nome obrigatório e único, pelo menos 3 pontos, taxa válida. */
export function validarZonas(zonas: ZonaEntrega[]): string | null {
  const vistos = new Set<string>();
  for (const z of zonas) {
    if (!z.nome.trim()) return "Dê um nome a cada área (ex.: o nome do bairro).";
    if (z.pontos.length < 3) return `A área "${z.nome}" precisa de pelo menos 3 pontos no mapa.`;
    if (!(z.taxa >= 0 && z.taxa <= 10000)) return `A taxa da área "${z.nome}" é inválida.`;
    const chave = z.nome.trim().toLowerCase();
    if (vistos.has(chave)) return `Há duas áreas chamadas "${z.nome}".`;
    vistos.add(chave);
  }
  return null;
}

/** Ray casting (plano lat/lng; ok em escala de cidade). pontos em [lat, lng], mesma ordem salva. */
export function pontoEmPoligono(pontos: [number, number][], lat: number, lng: number): boolean {
  let dentro = false;
  for (let i = 0, j = pontos.length - 1; i < pontos.length; j = i++) {
    const [yi, xi] = pontos[i];
    const [yj, xj] = pontos[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

/** A primeira zona ativa (na ordem da lista) cujo polígono contém o ponto, ou null. */
export function zonaDoPonto(zonas: ZonaEntrega[], lat: number | null | undefined, lng: number | null | undefined): ZonaEntrega | null {
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  for (const z of zonas) {
    if (z.ativa !== false && z.pontos.length >= 3 && pontoEmPoligono(z.pontos, lat, lng)) return z;
  }
  return null;
}
