export async function getLojaAberta(): Promise<boolean> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("loja_config")
    .select("aberto")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw error;
  return data?.aberto ?? true;
}
