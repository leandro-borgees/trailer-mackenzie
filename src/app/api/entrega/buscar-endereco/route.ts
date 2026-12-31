import { NextResponse } from "next/server";

// Busca de endereço pro editor de áreas no mapa (Configurações > Entrega): texto livre -> alguns
// pontos candidatos, pra ajudar o lojista a achar o lugar certo e centralizar o mapa lá (não precisa
// de login: é só navegação, nada é gravado). Nominatim do OpenStreetMap, mesmo provedor já usado em
// src/lib/entrega/geocodificar.ts; aqui sem CEP, com texto livre e sem o limite de 1 req/s (uso raro,
// disparado por uma pessoa digitando/clicando "Buscar").
const UA = "Trailler-Delivery/1.0 (+https://teifood.com.br)";

/** Tipo simplificado pro ícone do autocomplete (bairro, rua, município ou outro ponto). O Nominatim
 * manda o tipo mais confiável em `addresstype` (ex.: "municipality", "suburb"), não em `class`/`type`
 * (que pra qualquer divisão administrativa vêm genéricos, "boundary"/"administrative"). */
function tipoDoResultado(categoria?: string, addresstype?: string): "municipio" | "bairro" | "rua" | "ponto" {
  if (categoria === "highway") return "rua";
  if (addresstype && ["municipality", "city", "town", "village"].includes(addresstype)) return "municipio";
  if (addresstype && ["suburb", "neighbourhood", "quarter", "district", "city_district"].includes(addresstype)) return "bairro";
  return "ponto";
}

function distanciaKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (g: number) => (g * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Reduz o anel do polígono pra no máximo `max` pontos (amostragem simples), pra não mandar um
 * polígono de cidade inteiro com milhares de vértices pro navegador. */
function decimar(anel: [number, number][], max = 1200): [number, number][] {
  if (anel.length <= max) return anel;
  const passo = anel.length / max;
  const out: [number, number][] = [];
  for (let i = 0; i < max; i++) out.push(anel[Math.floor(i * passo)]);
  return out;
}

/** Extrai o maior anel externo (lng,lat) de uma geometria Polygon/MultiPolygon do Nominatim
 * (`polygon_geojson=1`), pro contorno pontilhado do município e pro "pintar o município inteiro". */
function anelExterno(geojson: unknown): [number, number][] | undefined {
  if (!geojson || typeof geojson !== "object") return undefined;
  const g = geojson as { type?: string; coordinates?: unknown };
  if (g.type === "Polygon" && Array.isArray(g.coordinates)) {
    const anel = g.coordinates[0] as [number, number][] | undefined;
    return anel && anel.length >= 3 ? decimar(anel) : undefined;
  }
  if (g.type === "MultiPolygon" && Array.isArray(g.coordinates)) {
    // pega o maior polígono (pela área do retângulo que o envolve) — ilhas/trechos menores ficam de fora
    let melhor: [number, number][] | undefined;
    let melhorArea = -1;
    for (const poligono of g.coordinates as [number, number][][][]) {
      const anel = poligono?.[0];
      if (!anel || anel.length < 3) continue;
      const lngs = anel.map((p) => p[0]);
      const lats = anel.map((p) => p[1]);
      const area = (Math.max(...lngs) - Math.min(...lngs)) * (Math.max(...lats) - Math.min(...lats));
      if (area > melhorArea) {
        melhorArea = area;
        melhor = anel;
      }
    }
    return melhor ? decimar(melhor) : undefined;
  }
  return undefined;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const q = params.get("q")?.trim();
  if (!q || q.length < 3) return NextResponse.json({ resultados: [] });
  const lojaLat = Number(params.get("lat"));
  const lojaLng = Number(params.get("lng"));
  const temLoja = Number.isFinite(lojaLat) && Number.isFinite(lojaLng);

  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", q);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "8");
    url.searchParams.set("countrycodes", "br");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("polygon_geojson", "1");
    // 0.0008 (bem mais fino que o 0.004 de antes): o Nominatim simplifica o contorno real do
    // OSM (Douglas-Peucker) antes de mandar, e no valor antigo até um rio virava uma linha reta —
    // testado ao vivo (São Paulo: 135 pontos em 0.004, contra ~1 200+ em 0.0008), o suficiente pra
    // seguir a margem de um rio sem cortar pro outro lado.
    url.searchParams.set("polygon_threshold", "0.0008");
    if (temLoja) {
      // viés de proximidade: pesa (não restringe, bounded=0) pelos ~2° de lat/lng ao redor da loja,
      // pra "Osas" sugerir Osasco/SP do lado antes de uma cidade homônima a 900 km
      url.searchParams.set("viewbox", `${lojaLng - 2},${lojaLat + 2},${lojaLng + 2},${lojaLat - 2}`);
      url.searchParams.set("bounded", "0");
    }
    const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "pt-BR" }, signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!r.ok) return NextResponse.json({ resultados: [] });
    const lista = (await r.json()) as Array<{
      lat: string;
      lon: string;
      display_name?: string;
      category?: string;
      addresstype?: string;
      boundingbox?: [string, string, string, string];
      geojson?: unknown;
    }>;
    let resultados = lista
      .map((x) => {
        const bbox = x.boundingbox?.map(Number) as [number, number, number, number] | undefined;
        const tipo = tipoDoResultado(x.category, x.addresstype);
        return {
          lat: Number(x.lat),
          lng: Number(x.lon),
          nome: x.display_name ?? "",
          tipo,
          // Nominatim manda [sul, norte, oeste, leste]; o MapLibre espera [lng,lat] em cada ponta
          // (sudoeste, nordeste) pro fitBounds — por isso [oeste,sul] e [leste,norte], nunca [lat,lng].
          bbox: bbox && bbox.every(Number.isFinite) ? ([[bbox[2], bbox[0]], [bbox[3], bbox[1]]] as [[number, number], [number, number]]) : undefined,
          // bairro também ganha contorno (igual município): o editor já pede os dois desde 31/12.
          limite: tipo === "municipio" || tipo === "bairro" ? anelExterno(x.geojson) : undefined,
        };
      })
      .filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lng));

    // dedupe (mesmo lugar sugerido 2x, arredondando a ~11 m) e ordena pela distância real da loja
    const vistos = new Set<string>();
    resultados = resultados.filter((x) => {
      const chave = `${x.nome}|${x.lat.toFixed(4)}|${x.lng.toFixed(4)}`;
      if (vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
    });
    if (temLoja) resultados.sort((a, b) => distanciaKm(lojaLat, lojaLng, a.lat, a.lng) - distanciaKm(lojaLat, lojaLng, b.lat, b.lng));
    return NextResponse.json({ resultados: resultados.slice(0, 6) });
  } catch {
    return NextResponse.json({ resultados: [] });
  }
}
