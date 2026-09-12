"use client";

export async function atualizarLojaAbertaSupabase(aberto: boolean): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("loja_config").update({ aberto }).eq("id", 1);
  if (error) throw error;
}
