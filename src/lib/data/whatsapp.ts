import { modoDemo, vazia } from "@/lib/mock/demo/modo";
export interface LojaWhatsapp {
  numero: string | null;
  chatbot_ativo: boolean;
  mensagem_boas_vindas: string | null;
  mensagem_fora_horario: string | null;
  horario_inicio: string | null; // "HH:MM:SS"
  horario_fim: string | null;
  avisar_pedido_pronto: boolean;
  mensagem_pedido_pronto: string | null;
}

// Sem a tabela (migration ainda não aplicada) devolve null em vez de derrubar a tela.
export async function getLojaWhatsapp(lojaId: string): Promise<LojaWhatsapp | null> {
  if (modoDemo) return vazia(lojaId) ? null : (await import("@/lib/mock/demo/gestao")).demoWhatsapp;
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("loja_whatsapp")
    .select("numero, chatbot_ativo, mensagem_boas_vindas, mensagem_fora_horario, horario_inicio, horario_fim, avisar_pedido_pronto, mensagem_pedido_pronto")
    .eq("loja_id", lojaId)
    .maybeSingle();
  if (error) {
    console.error("loja_whatsapp:", error.message);
    return null;
  }
  return data as LojaWhatsapp | null;
}
