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

export async function removerClienteManualSupabase(id: string): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("clientes_manuais").delete().eq("id", id);
  if (error) throw error;
}
