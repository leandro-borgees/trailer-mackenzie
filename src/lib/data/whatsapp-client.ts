"use client";

import type { LojaWhatsapp } from "./whatsapp";

const vazioParaNull = (v: string | null) => (v && v.trim() ? v.trim() : null);

export async function salvarLojaWhatsappSupabase(lojaId: string, d: LojaWhatsapp): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("loja_whatsapp").upsert({
    loja_id: lojaId,
    numero: vazioParaNull(d.numero)?.replace(/\D/g, "") ?? null,
    chatbot_ativo: d.chatbot_ativo,
    mensagem_boas_vindas: vazioParaNull(d.mensagem_boas_vindas),
    mensagem_fora_horario: vazioParaNull(d.mensagem_fora_horario),
    horario_inicio: vazioParaNull(d.horario_inicio),
    horario_fim: vazioParaNull(d.horario_fim),
    avisar_pedido_pronto: d.avisar_pedido_pronto,
    mensagem_pedido_pronto: vazioParaNull(d.mensagem_pedido_pronto),
    atualizado_em: new Date().toISOString(),
  });
  if (error) throw error;
}
