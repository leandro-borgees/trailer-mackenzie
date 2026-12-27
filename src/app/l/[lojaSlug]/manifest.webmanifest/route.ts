import { NextResponse, type NextRequest } from "next/server";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { montarManifest } from "@/lib/app/manifest";

/** `?app=painel` abre a Gestão. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ lojaSlug: string }> }) {
  const loja = await getLojaPorSlug((await params).lojaSlug);
  if (!loja) return new NextResponse(null, { status: 404 });
  const painel = request.nextUrl.searchParams.get("app") === "painel";
  return NextResponse.json(montarManifest(loja, painel), { headers: { "content-type": "application/manifest+json" } });
}
