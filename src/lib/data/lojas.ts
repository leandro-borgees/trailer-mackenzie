import { cache } from "react";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import type { Loja } from "@/lib/types";

// cache() dedupe por request: layout + page dentro de /l/[lojaSlug] chamam
// isso independentemente, mas resolvem a mesma loja com 1 única query real.
export const getLojaPorSlug = cache(async function getLojaPorSlug(slug: string): Promise<Loja | null> {
  if (!isSupabaseConfigured) return { id: "mock-loja", slug, nome: "Trailer do Erivan", ativa: true };

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase.from("lojas").select("id, slug, nome, ativa").eq("slug", slug).maybeSingle();
  if (error) throw error;
  return data;
});

export async function listarLojas(): Promise<Loja[]> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase.from("lojas").select("id, slug, nome, ativa").order("criado_em");
  if (error) throw error;
  return data ?? [];
}
