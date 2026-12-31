import { NextResponse } from "next/server";

// Busca de endereço pro editor de áreas no mapa (Configurações > Entrega): texto livre -> alguns
// pontos candidatos, pra ajudar o lojista a achar o lugar certo e centralizar o mapa lá (não precisa
// de login: é só navegação, nada é gravado). Nominatim do OpenStreetMap, mesmo provedor já usado em
// src/lib/entrega/geocodificar.ts; aqui sem CEP, com texto livre e sem o limite de 1 req/s (uso raro,
// disparado por uma pessoa clicando "Buscar").
const UA = "Trailler-Delivery/1.0 (+https://teifood.com.br)";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q")?.trim();
  if (!q || q.length < 3) return NextResponse.json({ resultados: [] });

  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", q);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "5");
    url.searchParams.set("countrycodes", "br");
    url.searchParams.set("addressdetails", "1");
    const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "pt-BR" }, signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!r.ok) return NextResponse.json({ resultados: [] });
    const lista = (await r.json()) as Array<{ lat: string; lon: string; display_name?: string }>;
    const resultados = lista
      .map((x) => ({ lat: Number(x.lat), lng: Number(x.lon), nome: x.display_name ?? "" }))
      .filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lng));
    return NextResponse.json({ resultados });
  } catch {
    return NextResponse.json({ resultados: [] });
  }
}
