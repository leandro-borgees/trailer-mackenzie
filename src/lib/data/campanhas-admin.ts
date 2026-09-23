export type TipoCampanha = "promocao" | "recuperacao" | "novidade" | "relacionamento";
export type PublicoCampanha = "todos" | "inativos_30_dias" | "recorrentes" | "aniversariantes";
export type CanalCampanha = "whatsapp" | "push" | "notificacao";
export type StatusCampanha = "rascunho" | "agendada" | "ativa" | "concluida" | "cancelada";

export interface Campanha {
  id: string;
  nome: string;
  tipo: TipoCampanha;
  publico_alvo: PublicoCampanha;
  canal: CanalCampanha | null;
  mensagem: string | null;
  status: StatusCampanha;
  agendada_para: string | null;
  criado_em: string;
}

export async function getCampanhasAdmin(lojaId: string): Promise<Campanha[]> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("campanhas")
    .select("id, nome, tipo, publico_alvo, canal, mensagem, status, agendada_para, criado_em")
    .eq("loja_id", lojaId)
    .order("criado_em", { ascending: false });
  if (error) throw error;

  return data ?? [];
}
