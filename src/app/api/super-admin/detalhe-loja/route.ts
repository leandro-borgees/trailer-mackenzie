import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDetalheVendasLoja } from "@/lib/data/super-admin-vendas";

export async function GET(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ erro: "Não autenticado." }, { status: 401 });
  const { data: souSuper, error: erroSuper } = await supabase.rpc("is_super_admin");
  if (erroSuper || souSuper !== true) return NextResponse.json({ erro: "Só o super admin pode ver isso." }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const lojaId = searchParams.get("lojaId");
  const dias = Number(searchParams.get("dias") ?? "30");
  if (!lojaId) return NextResponse.json({ erro: "lojaId obrigatório" }, { status: 400 });
  try {
    const detalhe = await getDetalheVendasLoja(lojaId, dias);
    return NextResponse.json(detalhe);
  } catch (e) {
    console.error("[super-admin/detalhe-loja]", e);
    return NextResponse.json({ erro: "Não deu pra carregar o detalhe dessa loja." }, { status: 500 });
  }
}
