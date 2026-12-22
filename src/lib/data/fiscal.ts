import { modoDemo, vazia } from "@/lib/mock/demo/modo";
export type RegimeTributario = "mei" | "simples_nacional" | "simples_nacional_excesso" | "regime_normal";

export interface LojaFiscal {
  razao_social: string | null;
  nome_fantasia: string | null;
  cnpj: string | null;
  inscricao_estadual: string | null;
  regime_tributario: RegimeTributario | null;
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  municipio: string | null;
  uf: string | null;
  ambiente: "homologacao" | "producao";
  habilita_nfe: boolean;
  habilita_nfce: boolean;
  habilita_nfse: boolean;
}

export interface ProdutoFiscal {
  id: string;
  nome: string;
  categoria: string | null;
  ncm: string | null;
  cfop: string | null;
  unidade_comercial: string | null;
  origem_mercadoria: string | null;
  cst_csosn: string | null;
}

// Sem as tabelas/colunas (migration ainda não aplicada) devolve vazio em vez
// de derrubar a tela.
export async function getLojaFiscal(lojaId: string): Promise<LojaFiscal | null> {
  if (modoDemo) return vazia(lojaId) ? null : (await import("@/lib/mock/demo/gestao")).demoFiscal;
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("loja_fiscal")
    .select(
      "razao_social, nome_fantasia, cnpj, inscricao_estadual, regime_tributario, cep, logradouro, numero, complemento, bairro, municipio, uf, ambiente, habilita_nfe, habilita_nfce, habilita_nfse",
    )
    .eq("loja_id", lojaId)
    .maybeSingle();
  if (error) {
    console.error("loja_fiscal:", error.message);
    return null;
  }
  return data as LojaFiscal | null;
}

export async function getProdutosFiscal(lojaId: string): Promise<{ produtos: ProdutoFiscal[]; pronto: boolean }> {
  if (modoDemo) return { produtos: [], pronto: true };
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("produtos")
    .select("id, nome, categoria, ncm, cfop, unidade_comercial, origem_mercadoria, cst_csosn")
    .eq("loja_id", lojaId)
    .eq("ativo", true)
    .order("nome");
  if (!error) return { produtos: (data ?? []) as ProdutoFiscal[], pronto: true };

  // colunas fiscais ainda não existem: lista só os produtos
  console.error("produtos fiscal:", error.message);
  const { data: basico } = await supabase.from("produtos").select("id, nome, categoria").eq("loja_id", lojaId).eq("ativo", true).order("nome");
  return {
    produtos: (basico ?? []).map((p) => ({ ...p, ncm: null, cfop: null, unidade_comercial: null, origem_mercadoria: null, cst_csosn: null })),
    pronto: false,
  };
}
