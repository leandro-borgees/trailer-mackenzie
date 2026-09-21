"use client";

export async function criarLojaSupabase(nome: string, slug: string): Promise<string> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { data, error } = await supabase.rpc("criar_loja", { p_nome: nome, p_slug: slug });
  if (error) throw error;
  return data as string;
}

export async function atualizarStatusLojaSupabase(id: string, ativa: boolean): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("lojas").update({ ativa }).eq("id", id);
  if (error) throw error;
}
