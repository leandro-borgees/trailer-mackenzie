"use client";

import type { Saque } from "@/lib/data/saques";

export async function solicitarSaqueSupabase(lojaId: string, valor: number): Promise<Saque> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { data, error } = await supabase
    .from("saques")
    .insert({ loja_id: lojaId, valor })
    .select()
    .single();
  if (error) throw error;
  return data;
}

// só cancela enquanto ainda não entrou em processamento — depois disso quem
// mexe no status é quem está processando o saque de fato (fora do app, por
// enquanto; ver nota em src/lib/data/saques.ts).
export async function cancelarSaqueSupabase(id: string): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { error } = await supabase.from("saques").update({ status: "cancelado" }).eq("id", id).eq("status", "solicitado");
  if (error) throw error;
}
