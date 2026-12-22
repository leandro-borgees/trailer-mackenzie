import { modoDemo } from "@/lib/mock/demo/modo";
import { cache } from "react";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import type { Loja } from "@/lib/types";

// cache() dedupe por request: layout + page dentro de /l/[lojaSlug] chamam
// isso independentemente, mas resolvem a mesma loja com 1 única query real.
export const getLojaPorSlug = cache(async function getLojaPorSlug(slug: string): Promise<Loja | null> {
  if (modoDemo) return (await import("@/lib/mock/demo/gestao")).demoLojas.find((l) => l.slug === slug) ?? { ...(await import("@/lib/mock/demo/gestao")).demoLojas[0], slug };
  if (!isSupabaseConfigured) return { id: "mock-loja", slug, nome: "Trailer do Erivan", ativa: true, cor_primaria: "#ff7a00" };

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lojas")
    .select("id, slug, nome, ativa, cor_primaria")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw error;
  return data;
});

export async function listarLojas(): Promise<Loja[]> {
  if (modoDemo) return (await import("@/lib/mock/demo/gestao")).demoLojas;
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase.from("lojas").select("id, slug, nome, ativa, cor_primaria").order("criado_em");
  if (error) throw error;
  return data ?? [];
}
