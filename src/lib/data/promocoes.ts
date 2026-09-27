import type { PromocaoVigente } from "@/lib/promocoes/aplicar";

// Promoções vigentes da loja (a RLS já filtra ativa + janela de vigência).
// Sem a tabela (migration ainda não aplicada) ou com erro, segue sem promoção
// em vez de derrubar o cardápio.
export async function getPromocoesVigentes(lojaId: string): Promise<PromocaoVigente[]> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("promocoes")
    .select("percentual, escopo, produto_id, categoria")
    .eq("loja_id", lojaId);
  if (error) {
    console.error("promocoes:", error.message);
    return [];
  }
  return (data ?? []).map((p) => ({ ...p, percentual: Number(p.percentual) })) as PromocaoVigente[];
}
