// Servidor: endereço -> coordenadas, sem chave paga.
//
// 1) Preferência: OpenStreetMap (Nominatim) pela RUA + cidade. Dá ponto no nível da rua/número, bem
//    melhor que o CEP. Política de uso do Nominatim: 1 requisição/s, User-Agent identificado, sem
//    autocompletar; serve pra volume de food truck. Pra volume alto, troque por um provedor pago
//    (ex.: Google Geocoding) reimplementando só `geocodificarEndereco`, mantendo o retorno.
// 2) Reserva: coordenada do CEP (BrasilAPI v2). ATENÇÃO: em várias cidades (ex.: Goiânia) ela é o
//    centro da CIDADE, igual pra todos os CEPs — por isso é só reserva e marcada como `precisao: "cep"`.
export interface EnderecoGeocodificado {
  cep: string;
  logradouro: string;
  bairro: string;
  cidade: string;
  uf: string;
  lat: number;
  lng: number;
  // "rua": achado pelo nome da rua (confiável); "cep": coordenada do CEP (pode ser só o centro da cidade)
  precisao: "rua" | "cep";
}

export interface EnderecoEntrada {
  cep: string;
  numero?: string;
  logradouro?: string;
  bairro?: string;
  cidade?: string;
  uf?: string;
}

export const soDigitos = (s: string) => s.replace(/\D/g, "");

const UA = "Trailler-Delivery/1.0 (+https://trailer-mackenzie.vercel.app)";

const semAcento = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

interface DadosCep {
  logradouro: string;
  bairro: string;
  cidade: string;
  uf: string;
  lat: number | null;
  lng: number | null;
}

async function consultarCep(cep: string): Promise<DadosCep | null> {
  try {
    const r = await fetch(`https://brasilapi.com.br/api/cep/v2/${cep}`, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (r.ok) {
      const j = (await r.json()) as {
        street?: string;
        neighborhood?: string;
        city?: string;
        state?: string;
        location?: { coordinates?: { latitude?: string | number; longitude?: string | number } };
      };
      const lat = Number(j.location?.coordinates?.latitude);
      const lng = Number(j.location?.coordinates?.longitude);
      const temCoord = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
      return {
        logradouro: j.street ?? "",
        bairro: j.neighborhood ?? "",
        cidade: j.city ?? "",
        uf: (j.state ?? "").toUpperCase(),
        lat: temCoord ? lat : null,
        lng: temCoord ? lng : null,
      };
    }
  } catch {
    // cai pro ViaCEP
  }
  try {
    const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!r.ok) return null;
    const j = (await r.json()) as { erro?: boolean; logradouro?: string; bairro?: string; localidade?: string; uf?: string };
    if (j.erro) return null;
    return { logradouro: j.logradouro ?? "", bairro: j.bairro ?? "", cidade: j.localidade ?? "", uf: (j.uf ?? "").toUpperCase(), lat: null, lng: null };
  } catch {
    return null;
  }
}

/** true só quando o ViaCEP responde que o CEP não existe (falha de rede não conta). */
export async function cepNaoExiste(cep: string): Promise<boolean> {
  try {
    const r = await fetch(`https://viacep.com.br/ws/${soDigitos(cep)}/json/`, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    return r.ok && !!((await r.json()) as { erro?: unknown }).erro;
  } catch {
    return false;
  }
}

// cache em memória (por instância do servidor) pra não repetir consulta do mesmo endereço
const cache = new Map<string, { em: number; v: { lat: number; lng: number } | null }>();
const CACHE_MS = 24 * 3600_000;
let ultimaChamada = 0;

async function nominatim(q: string, cidade: string): Promise<{ lat: number; lng: number } | null> {
  const chave = semAcento(q);
  const hit = cache.get(chave);
  if (hit && Date.now() - hit.em < CACHE_MS) return hit.v;

  // respeita 1 req/s do Nominatim
  const espera = ultimaChamada + 1100 - Date.now();
  if (espera > 0) await new Promise((r) => setTimeout(r, espera));
  ultimaChamada = Date.now();

  let v: { lat: number; lng: number } | null = null;
  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", q);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "3");
    url.searchParams.set("countrycodes", "br");
    url.searchParams.set("addressdetails", "1");
    const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "pt-BR" }, signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (r.ok) {
      const lista = (await r.json()) as Array<{ lat: string; lon: string; address?: Record<string, string> }>;
      // só aceita resultado da MESMA cidade (evita rua de mesmo nome em outra cidade)
      const alvo = semAcento(cidade);
      const achou = lista.find((x) => {
        const a = x.address ?? {};
        const c = a.city ?? a.town ?? a.municipality ?? a.village ?? a.city_district ?? "";
        return !alvo || semAcento(c) === alvo;
      });
      if (achou) {
        const lat = Number(achou.lat);
        const lng = Number(achou.lon);
        if (Number.isFinite(lat) && Number.isFinite(lng)) v = { lat, lng };
      }
    }
  } catch {
    // sem rede / timeout: cai pra reserva do CEP
  }
  // só guarda acerto; falha não vira "verdade" no cache
  if (v) cache.set(chave, { em: Date.now(), v });
  return v;
}

export async function geocodificarEndereco(e: EnderecoEntrada): Promise<EnderecoGeocodificado | null> {
  const cep = soDigitos(e.cep);
  if (cep.length !== 8) return null;

  const dados = await consultarCep(cep);
  const logradouro = (e.logradouro?.trim() || dados?.logradouro || "").trim();
  const bairro = (e.bairro?.trim() || dados?.bairro || "").trim();
  const cidade = (e.cidade?.trim() || dados?.cidade || "").trim();
  const uf = (e.uf?.trim() || dados?.uf || "").toUpperCase();
  if (!cidade) return null;

  const numero = e.numero?.trim();
  if (logradouro) {
    const tentativas = [
      numero ? `${logradouro} ${numero}, ${cidade}, ${uf}` : null,
      `${logradouro}, ${bairro}, ${cidade}, ${uf}`,
      `${logradouro}, ${cidade}, ${uf}`,
    ].filter((q): q is string => !!q && q.replace(/[,\s]/g, "").length > 0);

    for (const q of tentativas) {
      const p = await nominatim(q, cidade);
      if (p) return { cep, logradouro, bairro, cidade, uf, lat: p.lat, lng: p.lng, precisao: "rua" };
    }
  }

  if (dados?.lat != null && dados.lng != null) {
    return { cep, logradouro, bairro, cidade, uf, lat: dados.lat, lng: dados.lng, precisao: "cep" };
  }
  return null;
}
