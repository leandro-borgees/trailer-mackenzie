import type { PromocaoVigente } from "@/lib/promocoes/aplicar";

// Promoções vigentes da loja (a RLS já filtra ativa + janela de vigência).
// Sem a tabela (migration ainda não aplicada) ou com erro, segue sem promoção
// em vez de derrubar o cardápio.
export async function getPromocoesVigentes(lojaId: string): Promise<PromocaoVigente[]> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const agora = new Date().toISOString();

  const { data, error } = await supabase
    .from("promocoes")
    .select("percentual, escopo, produto_id, categoria, frete_gratis")
    .eq("loja_id", lojaId)
    // o admin da loja enxerga todas pela RLS: sem estes filtros ele veria promoção pausada ou encerrada no preço
    .eq("ativa", true)
    .or(`inicio.is.null,inicio.lte.${agora}`)
    .or(`fim.is.null,fim.gt.${agora}`);
  if (error) {
    console.error("promocoes:", error.message);
    return [];
  }
  return (data ?? []).map((p) => ({ ...p, percentual: Number(p.percentual) })) as PromocaoVigente[];
}
