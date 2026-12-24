import { modoDemo, vazia } from "@/lib/mock/demo/modo";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import type { AvaliacaoAdmin, ResumoAvaliacoes } from "./tipos";

const demo: (AvaliacaoAdmin & { nome: string })[] = [
  { id: "a1", pedido_id: "p1", nota: 5, nome: "Camila", comentario: "Chegou quente e rápido.", comentario_oculto: false, criado_em: "2026-12-22T22:10:00Z" },
  { id: "a2", pedido_id: "p2", nota: 4, nome: "Rafael", comentario: null, comentario_oculto: false, criado_em: "2026-12-21T23:00:00Z" },
];

/** null = sem avaliações para mostrar (inclusive banco sem a migration). */
export async function getAvaliacoesPublicas(lojaId: string): Promise<ResumoAvaliacoes | null> {
  if (modoDemo) return vazia(lojaId) ? null : { total: demo.length, media: 4.5, itens: demo };
  if (!isSupabaseConfigured) return null;
  const { createClient } = await import("@/lib/supabase/server");
  const { data, error } = await (await createClient()).rpc("avaliacoes_publicas", { p_loja_id: lojaId });
  const r = data as ResumoAvaliacoes | null;
  return error || !r?.total ? null : r;
}

/** null = a tabela ainda não existe. */
export async function getAvaliacoesAdmin(lojaId: string): Promise<AvaliacaoAdmin[] | null> {
  if (modoDemo) return vazia(lojaId) ? [] : demo;
  const { createClient } = await import("@/lib/supabase/server");
  const { data, error } = await (await createClient())
    .from("avaliacoes")
    .select("id, nota, comentario, comentario_oculto, criado_em, pedido_id")
    .eq("loja_id", lojaId)
    .order("criado_em", { ascending: false })
    .limit(200);
  if (error) {
    console.error("avaliacoes:", error.message);
    return null;
  }
  return data as AvaliacaoAdmin[];
}
