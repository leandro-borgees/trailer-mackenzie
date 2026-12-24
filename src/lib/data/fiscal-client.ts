"use client";

import { validarCampoFiscal } from "@/lib/fiscal/produto";
import type { LojaFiscal, PadraoFiscalLoja, ProdutoFiscal } from "./fiscal";

const vazioParaNull = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

/** Formata e confere um campo de imposto; vazio vira null. */
function imposto(tipo: Parameters<typeof validarCampoFiscal>[0], v: string | null | undefined): string | null {
  const r = validarCampoFiscal(tipo, v ?? "");
  if (r.erro) throw new Error(r.erro);
  return r.valor;
}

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
    habilita_nfe: dados.habilita_nfe,
    habilita_nfce: dados.habilita_nfce,
    habilita_nfse: dados.habilita_nfse,
    atualizado_em: new Date().toISOString(),
  });
  if (error) throw error;
}

// separado do salvar geral pra bater com o padrão da tela (cada seção do
// modal "Conta" salva sozinha) — ainda sem efeito real (emissão depende de
// conectar um emissor fiscal, ver CLAUDE.md).
export async function salvarTiposNotaSupabase(
  lojaId: string,
  tipos: { habilita_nfe: boolean; habilita_nfce: boolean; habilita_nfse: boolean },
): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("loja_fiscal").update({ ...tipos, atualizado_em: new Date().toISOString() }).eq("loja_id", lojaId);
  if (error) throw error;
}

export async function salvarProdutoFiscalSupabase(
  id: string,
  dados: Pick<ProdutoFiscal, "ncm" | "cfop" | "unidade_comercial" | "origem_mercadoria" | "cst_csosn" | "cest" | "pis_situacao" | "cofins_situacao">,
): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase
    .from("produtos")
    .update({
      ncm: imposto("ncm", dados.ncm),
      cfop: imposto("cfop", dados.cfop),
      unidade_comercial: imposto("unidade", dados.unidade_comercial),
      origem_mercadoria: imposto("origem", dados.origem_mercadoria),
      cst_csosn: imposto("situacaoTributaria", dados.cst_csosn),
      cest: imposto("cest", dados.cest),
      pis_situacao: imposto("pis", dados.pis_situacao),
      cofins_situacao: imposto("cofins", dados.cofins_situacao),
    })
    .eq("id", id);
  if (error) throw error;
}

export async function salvarPadraoFiscalSupabase(lojaId: string, padrao: PadraoFiscalLoja): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const linha = {
    padrao_cfop: imposto("cfop", padrao.padrao_cfop),
    padrao_origem: imposto("origem", padrao.padrao_origem),
    padrao_situacao: imposto("situacaoTributaria", padrao.padrao_situacao),
    padrao_unidade: imposto("unidade", padrao.padrao_unidade),
    padrao_pis: imposto("pis", padrao.padrao_pis),
    padrao_cofins: imposto("cofins", padrao.padrao_cofins),
  };
  const { data, error } = await createClient().from("loja_fiscal").update(linha).eq("loja_id", lojaId).select("loja_id");
  if (error) throw error;
  if (!data?.length) throw new Error("Salve os dados da empresa primeiro.");
}
