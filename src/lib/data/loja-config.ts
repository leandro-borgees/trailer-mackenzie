import { lojaEstaAberta, normalizarHorario, type DiaHorario, type ConfigAbertura } from "@/lib/loja/horario";
import { normalizarFaixas, type FaixaEntrega } from "@/lib/entrega/faixas";

export interface LojaEndereco {
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  referencia: string;
}

export interface LojaDadosPublicos {
  telefone: string;
  endereco: LojaEndereco;
  horario: DiaHorario[];
  aberturaAutomatica: boolean;
}

const COLUNAS_DADOS =
  "telefone, endereco_cep, endereco_logradouro, endereco_numero, endereco_complemento, endereco_bairro, endereco_cidade, endereco_uf, endereco_referencia, horario_funcionamento, abertura_automatica";

/** Loja aberta agora = chave manual + (se automática) horário de funcionamento. */
export async function getLojaAberta(lojaId: string): Promise<boolean> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("loja_config")
    .select("aberto, abertura_automatica, horario_funcionamento, endereco_uf")
    .eq("loja_id", lojaId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return true;
  return lojaEstaAberta(data);
}

/** O que o painel precisa pra saber, no aparelho, se a loja está aberta agora. */
export async function getConfigAbertura(lojaId: string): Promise<ConfigAbertura> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("loja_config")
    .select("aberto, abertura_automatica, horario_funcionamento, endereco_uf")
    .eq("loja_id", lojaId)
    .maybeSingle();
  if (error) throw error;
  return data ?? { aberto: true, abertura_automatica: false, horario_funcionamento: null, endereco_uf: null };
}

/** Estado da chave manual (o botão Abrir/Fechar do Dashboard), sem olhar o horário. */
export async function getChaveAberto(lojaId: string): Promise<boolean> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase.from("loja_config").select("aberto").eq("loja_id", lojaId).maybeSingle();
  if (error) throw error;
  return data?.aberto ?? true;
}

export async function getLojaDados(lojaId: string): Promise<LojaDadosPublicos> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase.from("loja_config").select(COLUNAS_DADOS).eq("loja_id", lojaId).maybeSingle();
  if (error) throw error;
  return {
    telefone: data?.telefone ?? "",
    endereco: {
      cep: data?.endereco_cep ?? "",
      logradouro: data?.endereco_logradouro ?? "",
      numero: data?.endereco_numero ?? "",
      complemento: data?.endereco_complemento ?? "",
      bairro: data?.endereco_bairro ?? "",
      cidade: data?.endereco_cidade ?? "",
      uf: data?.endereco_uf ?? "",
      referencia: data?.endereco_referencia ?? "",
    },
    horario: normalizarHorario(data?.horario_funcionamento),
    aberturaAutomatica: data?.abertura_automatica ?? false,
  };
}

export async function getTempoPreparoMinutos(lojaId: string): Promise<number> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("loja_config")
    .select("tempo_preparo_minutos")
    .eq("loja_id", lojaId)
    .maybeSingle();
  if (error) throw error;
  return data?.tempo_preparo_minutos ?? 20;
}

export interface ConfigEntregaAdmin {
  ativa: boolean;
  raioMaxKm: number | null;
  faixas: FaixaEntrega[];
  pedidoMinimo: number;
  acrescimoMin: number;
  localizada: boolean; // a loja já tem coordenadas (CEP geocodificado)
}

export async function getConfigEntregaAdmin(lojaId: string): Promise<ConfigEntregaAdmin> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("loja_config")
    .select("entrega_ativa, raio_max_km, faixas_entrega, pedido_minimo_entrega, entrega_acrescimo_min, loja_lat, loja_lng")
    .eq("loja_id", lojaId)
    .maybeSingle();
  if (error) throw error;
  return {
    ativa: data?.entrega_ativa ?? false,
    raioMaxKm: data?.raio_max_km == null ? null : Number(data.raio_max_km),
    faixas: normalizarFaixas(data?.faixas_entrega),
    pedidoMinimo: Number(data?.pedido_minimo_entrega ?? 0),
    acrescimoMin: data?.entrega_acrescimo_min ?? 20,
    localizada: data?.loja_lat != null && data?.loja_lng != null,
  };
}
