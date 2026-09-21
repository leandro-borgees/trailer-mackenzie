"use client";

export async function atualizarLojaAbertaSupabase(lojaId: string, aberto: boolean): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("loja_config").update({ aberto }).eq("loja_id", lojaId);
  if (error) throw error;
}
