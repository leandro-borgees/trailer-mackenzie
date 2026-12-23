// Confere sessão + admin da loja numa rota de API. A loja vem do slug, nunca de um id do navegador.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function adminDaRota(slug: unknown) {
  const nao = (status: number, error: string) => ({ erro: NextResponse.json({ error }, { status }) });
  if (typeof slug !== "string") return nao(400, "Loja não informada.");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return nao(401, "Sua sessão acabou. Entre de novo.");
  const { data: loja } = await supabase.from("lojas").select("id, nome").eq("slug", slug).maybeSingle();
  if (!loja) return nao(404, "Loja não encontrada.");
  const { data: souAdmin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: loja.id });
  if (!souAdmin) return nao(403, "Acesso negado.");
  return { supabase, lojaId: loja.id as string, nomeLoja: loja.nome as string, userId: user.id };
}
