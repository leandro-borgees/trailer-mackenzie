"use client";

import type { LojaFiscal, ProdutoFiscal } from "./fiscal";

const vazioParaNull = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

export async function salvarLojaFiscalSupabase(lojaId: string, dados: LojaFiscal): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("loja_fiscal").upsert({
    loja_id: lojaId,
    razao_social: vazioParaNull(dados.razao_social),
    nome_fantasia: vazioParaNull(dados.nome_fantasia),
    cnpj: vazioParaNull(dados.cnpj)?.replace(/\D/g, "") ?? null,
    inscricao_estadual: vazioParaNull(dados.inscricao_estadual),
    regime_tributario: dados.regime_tributario,
    cep: vazioParaNull(dados.cep)?.replace(/\D/g, "") ?? null,
    logradouro: vazioParaNull(dados.logradouro),
    numero: vazioParaNull(dados.numero),
    complemento: vazioParaNull(dados.complemento),
    bairro: vazioParaNull(dados.bairro),
    municipio: vazioParaNull(dados.municipio),
    uf: vazioParaNull(dados.uf)?.toUpperCase() ?? null,
    ambiente: dados.ambiente,
    atualizado_em: new Date().toISOString(),
  });
  if (error) throw error;
}

export async function salvarProdutoFiscalSupabase(
  id: string,
  dados: Pick<ProdutoFiscal, "ncm" | "cfop" | "unidade_comercial" | "origem_mercadoria" | "cst_csosn">,
): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase
    .from("produtos")
    .update({
      ncm: vazioParaNull(dados.ncm)?.replace(/\D/g, "") ?? null,
      cfop: vazioParaNull(dados.cfop)?.replace(/\D/g, "") ?? null,
      unidade_comercial: vazioParaNull(dados.unidade_comercial)?.toUpperCase() ?? null,
      origem_mercadoria: vazioParaNull(dados.origem_mercadoria),
      cst_csosn: vazioParaNull(dados.cst_csosn),
    })
    .eq("id", id);
  if (error) throw error;
}
