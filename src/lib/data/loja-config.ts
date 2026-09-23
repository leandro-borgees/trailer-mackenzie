export async function getLojaAberta(lojaId: string): Promise<boolean> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("loja_config")
    .select("aberto")
    .eq("loja_id", lojaId)
    .maybeSingle();
  if (error) throw error;
  return data?.aberto ?? true;
}

export async function getTempoPreparoMinutos(lojaId: string): Promise<number> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("loja_config")
    .select("tempo_preparo_minutos")
    .eq("loja_id", lojaId)
    .maybeSingle();
  if (error) throw error;
  return data?.tempo_preparo_minutos ?? 20;
}
