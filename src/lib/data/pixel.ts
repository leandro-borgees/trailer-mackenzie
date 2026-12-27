import { modoDemo } from "@/lib/mock/demo/modo";
import { pixelValido } from "@/lib/pixel";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

/** null quando a loja não preencheu (ou a coluna ainda não existe). */
export async function getPixelMeta(lojaId: string): Promise<string | null> {
  if (modoDemo || !isSupabaseConfigured) return null;
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data } = await supabase.from("loja_config").select("meta_pixel_id").eq("loja_id", lojaId).maybeSingle();
  return pixelValido(data?.meta_pixel_id) ? data.meta_pixel_id : null;
}
