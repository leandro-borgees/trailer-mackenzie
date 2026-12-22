// Quem pode mexer no WhatsApp da loja pelo painel: admin dela, loja liberada e envs presentes.
import { createClient } from "@/lib/supabase/server";
import { lojaLiberada, whatsappAtivo } from "./config";

export async function lojaDoAdmin(lojaId: unknown): Promise<{ id: string; slug: string } | null> {
  if (!whatsappAtivo() || typeof lojaId !== "string" || !lojaId) return null;
  const supabase = await createClient();
  const [{ data: loja }, { data: admin }] = await Promise.all([
    supabase.from("lojas").select("id, slug").eq("id", lojaId).maybeSingle(),
    supabase.rpc("is_admin_da_loja", { p_loja_id: lojaId }),
  ]);
  return loja && admin && lojaLiberada(loja.slug) ? loja : null;
}
