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

export async function atualizarCampanhaSupabase(
  id: string,
  campos: Partial<{
    nome: string;
    tipo: TipoCampanha;
    publico_alvo: PublicoCampanha;
    canal: CanalCampanha | null;
    mensagem: string | null;
    status: Campanha["status"];
  }>,
): Promise<Campanha> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { data, error } = await supabase
    .from("campanhas")
    .update({ ...campos, atualizado_em: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;

  return data;
}

export async function removerCampanhaSupabase(id: string): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("campanhas").delete().eq("id", id);
  if (error) throw error;
}

/** Marca que o cliente já recebeu a campanha (WhatsApp assistido). Idempotente. */
export async function registrarEnvioWhatsapp(lojaId: string, campanhaId: string, clienteId: string): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase
    .from("campanha_envios")
    .upsert({ loja_id: lojaId, campanha_id: campanhaId, cliente_id: clienteId, canal: "whatsapp" }, { onConflict: "campanha_id,cliente_id,canal", ignoreDuplicates: true });
  if (error) throw error;
}
