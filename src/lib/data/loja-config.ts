import { modoDemo, vazia } from "@/lib/mock/demo/modo";
import { lojaEstaAberta, normalizarHorario, type DiaHorario, type ConfigAbertura } from "@/lib/loja/horario";
import { normalizarFaixas, type FaixaEntrega } from "@/lib/entrega/faixas";
import { normalizarZonas, type ZonaEntrega } from "@/lib/entrega/zonas";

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
  if (modoDemo) return !vazia(lojaId);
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
  if (modoDemo) return { aberto: !vazia(lojaId), abertura_automatica: false, horario_funcionamento: null, endereco_uf: "SP" };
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
  if (modoDemo) return !vazia(lojaId);
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase.from("loja_config").select("aberto").eq("loja_id", lojaId).maybeSingle();
  if (error) throw error;
  return data?.aberto ?? true;
}

export async function getLojaDados(lojaId: string): Promise<LojaDadosPublicos> {
  if (modoDemo) return vazia(lojaId) ? { ...(await import("@/lib/mock/demo/gestao")).demoLojaDados, telefone: "", endereco: { cep: "", logradouro: "", numero: "", complemento: "", bairro: "", cidade: "", uf: "", referencia: "" } } : (await import("@/lib/mock/demo/gestao")).demoLojaDados;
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
  if (modoDemo) return 20;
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

/** Ordem de categorias escolhida pelo lojista (Cardápio > mover categoria pra cima/baixo);
 * null = ainda não mexeu, usa o padrão (categorias fixas + criação). */
export async function getOrdemCategorias(lojaId: string): Promise<string[] | null> {
  if (modoDemo) return null;
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase.from("loja_config").select("ordem_categorias").eq("loja_id", lojaId).maybeSingle();
  if (error) throw error;
  return Array.isArray(data?.ordem_categorias) ? data.ordem_categorias : null;
}

export interface ConfigEntregaAdmin {
  ativa: boolean;
  raioMaxKm: number | null;
  faixas: FaixaEntrega[];
  /** áreas desenhadas no mapa (opcional) */
  zonas: ZonaEntrega[];
  /** snapshot de antes do último salvamento, pra "Desfazer a última publicação" (histórico simples) */
  zonasAnterior: ZonaEntrega[];
  /** cenários (pré-configurações) salvos, ex. "dia normal"/"chuva"/"evento" */
  cenarios: { nome: string; zonas: ZonaEntrega[] }[];
  pedidoMinimo: number;
  acrescimoMin: number;
  localizada: boolean; // a loja já tem coordenadas (CEP geocodificado)
  lojaLat: number | null;
  lojaLng: number | null;
}

export async function getConfigEntregaAdmin(lojaId: string): Promise<ConfigEntregaAdmin> {
  if (modoDemo)
    return vazia(lojaId)
      ? { ativa: false, raioMaxKm: null, faixas: [], zonas: [], zonasAnterior: [], cenarios: [], pedidoMinimo: 0, acrescimoMin: 20, localizada: false, lojaLat: null, lojaLng: null }
      : (await import("@/lib/mock/demo/gestao")).demoEntrega;
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("loja_config")
    .select(
      "entrega_ativa, raio_max_km, faixas_entrega, zonas_entrega, zonas_entrega_anterior, zonas_entrega_cenarios, pedido_minimo_entrega, entrega_acrescimo_min, loja_lat, loja_lng",
    )
    .eq("loja_id", lojaId)
    .maybeSingle();
  if (error) throw error;
  const cenariosBrutos = Array.isArray(data?.zonas_entrega_cenarios) ? data.zonas_entrega_cenarios : [];
  return {
    ativa: data?.entrega_ativa ?? false,
    raioMaxKm: data?.raio_max_km == null ? null : Number(data.raio_max_km),
    faixas: normalizarFaixas(data?.faixas_entrega),
    zonas: normalizarZonas(data?.zonas_entrega),
    zonasAnterior: normalizarZonas(data?.zonas_entrega_anterior),
    cenarios: cenariosBrutos
      .filter((c): c is { nome?: unknown; zonas?: unknown } => !!c && typeof c === "object")
      .map((c) => ({ nome: typeof c.nome === "string" ? c.nome : "", zonas: normalizarZonas(c.zonas) }))
      .filter((c) => c.nome),
    pedidoMinimo: Number(data?.pedido_minimo_entrega ?? 0),
    acrescimoMin: data?.entrega_acrescimo_min ?? 20,
    localizada: data?.loja_lat != null && data?.loja_lng != null,
    lojaLat: data?.loja_lat == null ? null : Number(data.loja_lat),
    lojaLng: data?.loja_lng == null ? null : Number(data.loja_lng),
  };
}
