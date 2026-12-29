"use client";

import type { ClienteManual } from "./clientes-manuais";

const COLUNAS = "id, nome, celular, email, endereco, observacoes, cpf, data_nascimento, criado_em";

type Entrada = { nome: string; celular: string; email: string; endereco: string; observacoes: string; cpf?: string; data_nascimento?: string };

function linha(lojaId: string, l: Entrada) {
  return {
    loja_id: lojaId,
    nome: l.nome.trim(),
    celular: l.celular.trim() || null,
    email: l.email.trim() || null,
    endereco: l.endereco.trim() || null,
    observacoes: l.observacoes.trim() || null,
    cpf: l.cpf?.trim() || null,
    data_nascimento: l.data_nascimento?.trim() || null,
  };
}

export async function inserirClienteManualSupabase(lojaId: string, input: Entrada): Promise<ClienteManual> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { data, error } = await supabase.from("clientes_manuais").insert(linha(lojaId, input)).select(COLUNAS).single();
  if (error) throw error;
  return data;
}

export async function atualizarClienteManualSupabase(id: string, input: Entrada): Promise<ClienteManual> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { loja_id: _loja_id, ...dados } = linha("", input);
  void _loja_id;
  const { data, error } = await supabase.from("clientes_manuais").update(dados).eq("id", id).select(COLUNAS).single();
  if (error) throw error;
  return data;
}

// Importação em lote (CSV): insere de uma vez, sem checar duplicidade (a tela já filtrou
// antes de chamar). Nome é obrigatório; o resto fica null se vier vazio.
export async function inserirClientesManuaisEmLoteSupabase(lojaId: string, linhas: Entrada[]): Promise<ClienteManual[]> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { data, error } = await supabase
    .from("clientes_manuais")
    .insert(linhas.map((l) => linha(lojaId, l)))
    .select(COLUNAS);
  if (error) throw error;
  return data ?? [];
}

export async function removerClienteManualSupabase(id: string): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("clientes_manuais").delete().eq("id", id);
  if (error) throw error;
}
