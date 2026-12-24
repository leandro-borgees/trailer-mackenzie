import { modoDemo } from "@/lib/mock/demo/modo";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

export interface MidiaLoja {
  logo: string | null;
  capa: string | null;
}

/** Consulta separada de propósito: null = a migration ainda não foi aplicada, e a tela segue sem capa e logo. */
export async function getMidiaLoja(lojaId: string): Promise<MidiaLoja | null> {
  if (modoDemo || !isSupabaseConfigured) return { logo: null, capa: null };
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase.from("loja_config").select("logo_url, capa_url").eq("loja_id", lojaId).maybeSingle();
  if (error) return null;
  return { logo: data?.logo_url ?? null, capa: data?.capa_url ?? null };
}
