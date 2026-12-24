import { NextResponse, type NextRequest } from "next/server";
import base from "../../../../../public/manifest.json";
import { getLojaPorSlug } from "@/lib/data/lojas";

/** Manifest por loja: o app instalado abre esta loja, não a da raiz do site. `?app=painel` abre a Gestão. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ lojaSlug: string }> }) {
  const loja = await getLojaPorSlug((await params).lojaSlug);
  if (!loja) return new NextResponse(null, { status: 404 });
  const painel = request.nextUrl.searchParams.get("app") === "painel";
  const inicio = `/l/${loja.slug}/${painel ? "gestao" : "cardapio"}`;
  return NextResponse.json(
    { ...base, id: inicio, start_url: inicio, scope: "/", name: painel ? `${loja.nome} (painel)` : loja.nome, short_name: loja.nome },
    { headers: { "content-type": "application/manifest+json" } },
  );
}
