"use client";

export async function atualizarLojaAbertaSupabase(lojaId: string, aberto: boolean): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("loja_config").update({ aberto }).eq("loja_id", lojaId);
  if (error) throw error;
}

export async function atualizarTempoPreparoSupabase(lojaId: string, minutos: number): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("loja_config").update({ tempo_preparo_minutos: minutos }).eq("loja_id", lojaId);
  if (error) throw error;
}

export interface DadosLojaEntrada {
  telefone: string;
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  referencia: string;
}

const vazioParaNulo = (s: string) => (s.trim() === "" ? null : s.trim());

export async function atualizarDadosLojaSupabase(lojaId: string, d: DadosLojaEntrada): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase
    .from("loja_config")
    .update({
      telefone: vazioParaNulo(d.telefone),
      endereco_cep: vazioParaNulo(d.cep),
      endereco_logradouro: vazioParaNulo(d.logradouro),
      endereco_numero: vazioParaNulo(d.numero),
      endereco_complemento: vazioParaNulo(d.complemento),
      endereco_bairro: vazioParaNulo(d.bairro),
      endereco_cidade: vazioParaNulo(d.cidade),
      endereco_uf: vazioParaNulo(d.uf)?.toUpperCase() ?? null,
      endereco_referencia: vazioParaNulo(d.referencia),
    })
    .eq("loja_id", lojaId);
  if (error) throw error;
}

export async function atualizarHorarioLojaSupabase(
  lojaId: string,
  horario: Array<{ dia: number; ativo: boolean; abre: string; fecha: string }>,
  aberturaAutomatica: boolean,
): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase
    .from("loja_config")
    .update({ horario_funcionamento: horario, abertura_automatica: aberturaAutomatica })
    .eq("loja_id", lojaId);
  if (error) throw error;
}
