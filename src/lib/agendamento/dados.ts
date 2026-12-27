import { modoDemo } from "@/lib/mock/demo/modo";
import { horarioPadrao, normalizarHorario } from "@/lib/loja/horario";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { horariosParaAgendar, type ConfigAgenda } from "./horarios";

export type RegraAgenda = { agendamento_ativo: boolean; agendamento_antecedencia_min: number; agendamento_dias: number };

/** null = a loja não aceita agendamento agora (desligado, sem horário cadastrado ou fechada na chave manual). */
export async function getAgenda(lojaId: string): Promise<ConfigAgenda | null> {
  if (modoDemo || !isSupabaseConfigured) return modoDemo ? { ativo: true, antecedenciaMin: 60, dias: 2, horario: horarioPadrao(), uf: "SP" } : null;
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data } = await supabase
    .from("loja_config")
    .select("aberto, agendamento_ativo, agendamento_antecedencia_min, agendamento_dias, horario_funcionamento, endereco_uf")
    .eq("loja_id", lojaId)
    .maybeSingle();
  if (!data?.agendamento_ativo || !data.aberto || !data.horario_funcionamento) return null;
  const agenda = { ativo: true, antecedenciaMin: data.agendamento_antecedencia_min, dias: data.agendamento_dias, horario: normalizarHorario(data.horario_funcionamento), uf: data.endereco_uf };
  // sem nenhum horário no período não há o que oferecer
  return horariosParaAgendar(agenda).length ? agenda : null;
}

export async function getRegraAgenda(lojaId: string): Promise<RegraAgenda | null> {
  const padrao = { agendamento_ativo: false, agendamento_antecedencia_min: 60, agendamento_dias: 2 };
  if (modoDemo || !isSupabaseConfigured) return padrao;
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase.from("loja_config").select("agendamento_ativo, agendamento_antecedencia_min, agendamento_dias").eq("loja_id", lojaId).maybeSingle();
  return error ? null : (data ?? padrao);
}
