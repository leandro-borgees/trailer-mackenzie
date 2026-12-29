import { modoDemo, vazia } from "@/lib/mock/demo/modo";
export type EscopoPromocao = "produto" | "categoria";

export interface PromocaoAdmin {
  id: string;
  nome: string;
  percentual: number;
  escopo: EscopoPromocao;
  produto_id: string | null;
  categoria: string | null;
  inicio: string | null;
  fim: string | null;
  ativa: boolean;
  criado_em: string;
  /** false: pedido com item desta promoção não aceita cupom/código/cashback */
  permite_cupom: boolean;
  /** true: pedido com item desta promoção sai com a entrega grátis */
  frete_gratis: boolean;
}

const COLUNAS = "id, nome, percentual, escopo, produto_id, categoria, inicio, fim, ativa, criado_em, permite_cupom, frete_gratis";

// Leitura server-side, todas as promoções da loja (admin). Sem a tabela
// (migration ainda não aplicada) devolve lista vazia.
export async function getPromocoesAdmin(lojaId: string): Promise<PromocaoAdmin[]> {
  if (modoDemo) return vazia(lojaId) ? [] : (await import("@/lib/mock/demo/gestao")).demoPromocoes;
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const { data, error } = await supabase.from("promocoes").select(COLUNAS).eq("loja_id", lojaId).order("criado_em", { ascending: false });
  if (error) {
    console.error("promocoes:", error.message);
    return [];
  }
  return (data ?? []).map((p) => ({ ...p, percentual: Number(p.percentual) })) as PromocaoAdmin[];
}
