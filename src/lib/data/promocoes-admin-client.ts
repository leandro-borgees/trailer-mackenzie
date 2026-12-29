"use client";

import type { EscopoPromocao, PromocaoAdmin } from "./promocoes-admin";

const COLUNAS = "id, nome, percentual, escopo, produto_id, categoria, inicio, fim, ativa, criado_em, permite_cupom, frete_gratis";

export async function criarPromocaoSupabase(
  lojaId: string,
  input: {
    nome: string;
    percentual: number;
    escopo: EscopoPromocao;
    produtoId: string | null;
    categoria: string | null;
    inicio: string | null;
    fim: string | null;
    permiteCupom: boolean;
    freteGratis: boolean;
  },
): Promise<PromocaoAdmin> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { data, error } = await supabase
    .from("promocoes")
    .insert({
      loja_id: lojaId,
      nome: input.nome.trim(),
      percentual: input.percentual,
      escopo: input.escopo,
      produto_id: input.escopo === "produto" ? input.produtoId : null,
      categoria: input.escopo === "categoria" ? input.categoria : null,
      inicio: input.inicio,
      fim: input.fim,
      permite_cupom: input.permiteCupom,
      frete_gratis: input.freteGratis,
    })
    .select(COLUNAS)
    .single();
  if (error) throw error;
  return { ...data, percentual: Number(data.percentual) } as PromocaoAdmin;
}

export async function alternarPromocaoSupabase(id: string, ativa: boolean): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("promocoes").update({ ativa }).eq("id", id);
  if (error) throw error;
}

export async function removerPromocaoSupabase(id: string): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("promocoes").delete().eq("id", id);
  if (error) throw error;
}

export async function atualizarPromocaoSupabase(
  id: string,
  input: {
    nome: string;
    percentual: number;
    escopo: EscopoPromocao;
    produtoId: string | null;
    categoria: string | null;
    inicio: string | null;
    fim: string | null;
    permiteCupom: boolean;
    freteGratis: boolean;
  },
): Promise<PromocaoAdmin> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { data, error } = await supabase
    .from("promocoes")
    .update({
      nome: input.nome.trim(),
      percentual: input.percentual,
      escopo: input.escopo,
      produto_id: input.escopo === "produto" ? input.produtoId : null,
      categoria: input.escopo === "categoria" ? input.categoria : null,
      inicio: input.inicio,
      fim: input.fim,
      permite_cupom: input.permiteCupom,
      frete_gratis: input.freteGratis,
    })
    .eq("id", id)
    .select(COLUNAS)
    .single();
  if (error) throw error;
  return { ...data, percentual: Number(data.percentual) } as PromocaoAdmin;
}
