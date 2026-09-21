"use client";

export async function atualizarBrandingLojaSupabase(lojaId: string, corPrimaria: string): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.rpc("atualizar_branding_loja", { p_loja_id: lojaId, p_cor_primaria: corPrimaria });
  if (error) throw error;
}
