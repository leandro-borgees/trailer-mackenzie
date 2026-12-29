"use client";

import type { ClienteManual } from "./clientes-manuais";

export async function inserirClienteManualSupabase(
  lojaId: string,
  input: { nome: string; celular: string; email: string; endereco: string; observacoes: string },
): Promise<ClienteManual> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { data, error } = await supabase
    .from("clientes_manuais")
    .insert({
      loja_id: lojaId,
      nome: input.nome.trim(),
      celular: input.celular.trim() || null,
      email: input.email.trim() || null,
      endereco: input.endereco.trim() || null,
      observacoes: input.observacoes.trim() || null,
    })
    .select("id, nome, celular, email, endereco, observacoes, criado_em")
    .single();
  if (error) throw error;
  return data;
}

export async function atualizarClienteManualSupabase(
  id: string,
  input: { nome: string; celular: string; email: string; endereco: string; observacoes: string },
): Promise<ClienteManual> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { data, error } = await supabase
    .from("clientes_manuais")
    .update({
      nome: input.nome.trim(),
      celular: input.celular.trim() || null,
      email: input.email.trim() || null,
      endereco: input.endereco.trim() || null,
      observacoes: input.observacoes.trim() || null,
    })
    .eq("id", id)
    .select("id, nome, celular, email, endereco, observacoes, criado_em")
    .single();
  if (error) throw error;
  return data;
}

// Importação em lote (CSV): insere de uma vez, sem checar duplicidade (a tela já filtrou
// antes de chamar). Nome é obrigatório; o resto fica null se vier vazio.
export async function inserirClientesManuaisEmLoteSupabase(
  lojaId: string,
  linhas: { nome: string; celular: string; email: string; endereco: string; observacoes: string }[],
): Promise<ClienteManual[]> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { data, error } = await supabase
    .from("clientes_manuais")
    .insert(
      linhas.map((l) => ({
        loja_id: lojaId,
        nome: l.nome.trim(),
        celular: l.celular.trim() || null,
        email: l.email.trim() || null,
        endereco: l.endereco.trim() || null,
        observacoes: l.observacoes.trim() || null,
      })),
    )
    .select("id, nome, celular, email, endereco, observacoes, criado_em");
  if (error) throw error;
  return data ?? [];
}

export async function removerClienteManualSupabase(id: string): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("clientes_manuais").delete().eq("id", id);
  if (error) throw error;
}
