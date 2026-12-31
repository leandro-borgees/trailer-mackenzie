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

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q")?.trim();
  if (!q || q.length < 3) return NextResponse.json({ resultados: [] });

  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", q);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "6");
    url.searchParams.set("countrycodes", "br");
    url.searchParams.set("addressdetails", "1");
    const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "pt-BR" }, signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!r.ok) return NextResponse.json({ resultados: [] });
    const lista = (await r.json()) as Array<{
      lat: string;
      lon: string;
      display_name?: string;
      category?: string;
      addresstype?: string;
      boundingbox?: [string, string, string, string];
    }>;
    const resultados = lista
      .map((x) => {
        const bbox = x.boundingbox?.map(Number) as [number, number, number, number] | undefined;
        return {
          lat: Number(x.lat),
          lng: Number(x.lon),
          nome: x.display_name ?? "",
          tipo: tipoDoResultado(x.category, x.addresstype),
          // Nominatim manda [sul, norte, oeste, leste]; o MapLibre espera [lng,lat] em cada ponta
          // (sudoeste, nordeste) pro fitBounds — por isso [oeste,sul] e [leste,norte], nunca [lat,lng].
          bbox: bbox && bbox.every(Number.isFinite) ? ([[bbox[2], bbox[0]], [bbox[3], bbox[1]]] as [[number, number], [number, number]]) : undefined,
        };
      })
      .filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lng));
    return NextResponse.json({ resultados });
  } catch {
    return NextResponse.json({ resultados: [] });
  }
}
