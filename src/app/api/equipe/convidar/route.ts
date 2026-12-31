import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { criarTokenConvite } from "@/lib/loja/convite";
import { emailValido } from "@/lib/validacao";

const PAPEIS = ["gerente", "atendente", "operador"] as const;

// Convite de um membro da equipe (gerente/atendente/operador) pro dono da loja — o papel
// vem sempre do servidor, nunca de volta do cliente sem checar: só dono muda equipe.
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const corpo = (await request.json().catch(() => null)) as { lojaSlug?: unknown; email?: unknown; papel?: unknown } | null;
  const email = typeof corpo?.email === "string" ? corpo.email.trim().toLowerCase() : "";
  const papel = corpo?.papel;
  if (typeof corpo?.lojaSlug !== "string" || !emailValido(email) || !PAPEIS.includes(papel as (typeof PAPEIS)[number])) {
    return NextResponse.json({ error: "Informe um e-mail válido e um papel (gerente, atendente ou operador)." }, { status: 400 });
  }

  const { data: loja } = await supabase.from("lojas").select("id").eq("slug", corpo.lojaSlug).maybeSingle();
  if (!loja) return NextResponse.json({ error: "Loja não encontrada." }, { status: 404 });

  // admin_papel_da_loja devolve 'dono' por padrão pra quem não tem linha em loja_admins
  // (ex.: super admin olhando outra loja) — por isso confere is_admin_da_loja também.
  const { data: souAdmin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: loja.id });
  const { data: meuPapel, error } = await supabase.rpc("admin_papel_da_loja", { p_loja_id: loja.id });
  if (error || souAdmin !== true || meuPapel !== "dono") {
    return NextResponse.json({ error: "Só o dono da loja convida gente pra equipe." }, { status: 403 });
  }

  const link = `${new URL(request.url).origin}/teifood/convite#${criarTokenConvite(loja.id, email, papel as "gerente" | "atendente" | "operador")}`;
  return NextResponse.json({ link });
}
