// Rota por ruas (openrouteservice). Desligada sem ORS_API_KEY: aí o mapa não desenha linha nenhuma
// e a previsão continua sendo a estimativa em linha reta. Sem moto no serviço: usa o perfil de carro.
type Ponto = { lat: number; lng: number };
export interface Rota {
  linha: [number, number][];
  km: number;
  min: number;
}

const cache = new Map<string, { ate: number; rota: Rota | null }>();

export async function calcularRota(de: Ponto, para: Ponto): Promise<Rota | null> {
  const chave = process.env.ORS_API_KEY;
  if (!chave) return null;
  // ~100 m: o entregador parado ou andando pouco não gasta consulta
  const k = [de.lat, de.lng, para.lat, para.lng].map((n) => n.toFixed(3)).join(",");
  const antes = cache.get(k);
  if (antes && antes.ate > Date.now()) return antes.rota;
  let rota: Rota | null = null;
  try {
    const r = await fetch("https://api.openrouteservice.org/v2/directions/driving-car/geojson", {
      method: "POST",
      headers: { Authorization: chave, "Content-Type": "application/json" },
      body: JSON.stringify({ coordinates: [[de.lng, de.lat], [para.lng, para.lat]] }),
      signal: AbortSignal.timeout(4000),
    });
    if (r.ok) {
      const f = (await r.json())?.features?.[0];
      const s = f?.properties?.summary;
      if (s && Array.isArray(f.geometry?.coordinates)) {
        rota = { linha: f.geometry.coordinates.map(([lng, lat]: [number, number]) => [lat, lng]), km: s.distance / 1000, min: Math.ceil(s.duration / 60) };
      }
    }
  } catch {
    // roteador fora do ar: segue sem rota
  }
  if (cache.size > 500) cache.clear();
  cache.set(k, { ate: Date.now() + (rota ? 120_000 : 30_000), rota });
  return rota;
}
