import { modoDemo, vazia } from "@/lib/mock/demo/modo";
import type { Disputa } from "@/lib/types";
import { resolverItensDaDisputa } from "./disputas-resolver";

const COLUNAS = "id, pedido_id, pedido_origem_id, acao, mensagem, expira_em, acao_timeout, status, itens";

/** Disputas (pedidos de cancelamento do iFood) ainda sem resposta. A RLS deixa
 * só o admin da loja ler. Sem Supabase (modo mock) não há disputa. */
export async function getDisputasPendentes(lojaId: string): Promise<Disputa[]> {
  if (modoDemo) return vazia(lojaId) ? [] : (await import("@/lib/mock/demo/pedidos")).demoDisputas();
  const { isSupabaseConfigured } = await import("@/lib/supabase/is-configured");
  if (!isSupabaseConfigured) return [];

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ifood_disputas")
    .select(COLUNAS)
    .eq("loja_id", lojaId)
    .eq("status", "pendente")
    .order("expira_em", { ascending: true });
  if (error) throw error;
  return resolverItensDaDisputa(supabase, (data ?? []) as Disputa[]);
}
