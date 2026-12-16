import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { criarTokenConvite } from "@/lib/loja/convite";
import { emailValido } from "@/lib/validacao";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const { data: souSuper, error } = await supabase.rpc("is_super_admin");
  if (error || souSuper !== true) return NextResponse.json({ error: "Só o super admin pode convidar." }, { status: 403 });

  const corpo = (await request.json().catch(() => null)) as { lojaId?: unknown; email?: unknown } | null;
  const email = typeof corpo?.email === "string" ? corpo.email.trim().toLowerCase() : "";
  if (typeof corpo?.lojaId !== "string" || !emailValido(email)) {
    return NextResponse.json({ error: "Informe um e-mail válido." }, { status: 400 });
  }
  const { data: loja } = await supabase.from("lojas").select("id").eq("id", corpo.lojaId).maybeSingle();
  if (!loja) return NextResponse.json({ error: "Loja não encontrada." }, { status: 404 });

  // o token vai no fragmento (#): não chega a log de servidor nem a prévia de link do WhatsApp
  const link = `${new URL(request.url).origin}/mesaviva/convite#${criarTokenConvite(loja.id, email)}`;
  return NextResponse.json({ link });
}
