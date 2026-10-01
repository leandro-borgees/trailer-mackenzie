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

export interface EnvioCampanha {
  campanha_id: string;
  cliente_id: string;
  canal: "whatsapp" | "push";
}

export async function getEnviosAdmin(lojaId: string): Promise<EnvioCampanha[]> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const { data, error } = await supabase.from("campanha_envios").select("campanha_id, cliente_id, canal").eq("loja_id", lojaId);
  if (error) throw error;
  return (data ?? []) as EnvioCampanha[];
}

/** Clientes que dá pra alcançar por push: têm inscrição na loja E ativaram o aviso de novidades. */
export async function getClientesComPush(lojaId: string): Promise<string[]> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const { data: inscricoes, error } = await supabase.from("push_subscriptions").select("cliente_id").eq("loja_id", lojaId);
  if (error) throw error;
  const ids = [...new Set((inscricoes ?? []).map((i) => i.cliente_id))];
  if (ids.length === 0) return [];

  const { data: perfis, error: erroPerfis } = await supabase.from("perfis").select("id").eq("notificacoes_cardapio", true).in("id", ids);
  if (erroPerfis) throw erroPerfis;
  return (perfis ?? []).map((p) => p.id);
}
