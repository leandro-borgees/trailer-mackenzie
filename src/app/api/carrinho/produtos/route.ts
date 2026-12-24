import { NextResponse } from "next/server";
import { getProdutos } from "@/lib/data/produtos";
import { modoDemo } from "@/lib/mock/demo/modo";

/** Cardápio de agora (o mesmo que é público na página), pra conferir o carrinho salvo no aparelho. */
export async function GET(request: Request) {
  const lojaId = new URL(request.url).searchParams.get("lojaId") ?? "";
  if (!lojaId || (!modoDemo && !/^[0-9a-f-]{36}$/i.test(lojaId))) return NextResponse.json({ error: "Loja não informada." }, { status: 400 });
  try {
    return NextResponse.json({ produtos: await getProdutos(lojaId, { paraCliente: true }) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("carrinho/produtos:", e);
    return NextResponse.json({ error: "Não foi possível conferir o cardápio." }, { status: 500 });
  }
}
