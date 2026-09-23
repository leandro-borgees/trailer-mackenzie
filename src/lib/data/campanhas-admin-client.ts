"use client";

import type { Campanha, CanalCampanha, PublicoCampanha, TipoCampanha } from "./campanhas-admin";

export async function criarCampanhaSupabase(
  lojaId: string,
  input: { nome: string; tipo: TipoCampanha; publicoAlvo: PublicoCampanha; canal: CanalCampanha | null; mensagem: string },
): Promise<Campanha> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { data, error } = await supabase
    .from("campanhas")
    .insert({
      loja_id: lojaId,
      nome: input.nome,
      tipo: input.tipo,
      publico_alvo: input.publicoAlvo,
      canal: input.canal,
      mensagem: input.mensagem || null,
      status: "rascunho",
    })
    .select()
    .single();
  if (error) throw error;

  return data;
}
