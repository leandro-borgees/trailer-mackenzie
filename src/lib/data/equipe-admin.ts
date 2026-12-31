"use client";

import { createClient } from "@/lib/supabase/client";

export interface MembroEquipe {
  perfil_id: string;
  nome: string;
  sobrenome: string;
  email: string;
  papel: "dono" | "gerente" | "atendente" | "operador";
  eh_voce: boolean;
}

export async function listarEquipeSupabase(lojaId: string): Promise<MembroEquipe[]> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc("loja_equipe", { p_loja_id: lojaId });
  if (error) throw error;
  return (data ?? []) as MembroEquipe[];
}

export async function mudarPapelEquipeSupabase(lojaId: string, perfilId: string, papel: "dono" | "gerente" | "atendente" | "operador"): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.rpc("loja_equipe_mudar_papel", { p_loja_id: lojaId, p_perfil_id: perfilId, p_papel: papel });
  if (error) throw error;
}

export async function removerDaEquipeSupabase(lojaId: string, perfilId: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.rpc("loja_equipe_remover", { p_loja_id: lojaId, p_perfil_id: perfilId });
  if (error) throw error;
}

export async function convidarEquipeSupabase(lojaSlug: string, email: string, papel: "gerente" | "atendente" | "operador"): Promise<string> {
  const resposta = await fetch("/api/equipe/convidar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lojaSlug, email, papel }),
  });
  const corpo = (await resposta.json().catch(() => ({}))) as { link?: string; error?: string };
  if (!resposta.ok || !corpo.link) throw new Error(corpo.error ?? "Não deu pra gerar o convite.");
  return corpo.link;
}
