// Servidor: cota a entrega de uma loja para um CEP. A taxa SEMPRE nasce aqui (nunca vem do client).
import { cepNaoExiste, geocodificarEndereco, type EnderecoEntrada, type EnderecoGeocodificado } from "./geocodificar";
import { distanciaKm, faixaPorDistancia, minimoDaFaixa, normalizarFaixas, taxaPorDistancia, type FaixaEntrega } from "./faixas";
import { normalizarZonas, zonaDoPonto } from "./zonas";

export interface ConfigEntrega {
  entrega_ativa: boolean;
  entrega_modo: "propria" | "parceira";
  loja_lat: number | null;
  loja_lng: number | null;
  raio_max_km: number | null;
  faixas_entrega: unknown;
  /** áreas desenhadas no mapa; vencem a faixa por distância quando o endereço cai dentro de uma */
  zonas_entrega: unknown;
  pedido_minimo_entrega: number;
  entrega_acrescimo_min: number;
}

export type ResultadoCotacao =
  | {
      ok: true;
      distancia_km: number;
      taxa: number;
      endereco: EnderecoGeocodificado;
      // true quando só achamos a coordenada do CEP (pode ser o centro da cidade): a taxa é uma estimativa
      aproximado: boolean;
      acrescimo_min: number;
      pedido_minimo: number;
      /** nome da região da faixa (ex.: "Condomínio Vale Verde"), só exibição; null se a faixa não tem nome */
      nome_faixa: string | null;
      /** tempo estimado de entrega (min) próprio da faixa; null = usa só o tempo de preparo + acrescimo_min */
      tempo_estimado_min: number | null;
    }
  | { ok: false; motivo: "desativada" | "loja_sem_localizacao" | "cep_nao_encontrado" | "fora_da_area"; mensagem: string };

export async function lerConfigEntrega(lojaId: string): Promise<ConfigEntrega | null> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("loja_config")
    .select("entrega_ativa, entrega_modo, loja_lat, loja_lng, raio_max_km, faixas_entrega, zonas_entrega, pedido_minimo_entrega, entrega_acrescimo_min")
    .eq("loja_id", lojaId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    ...data,
    raio_max_km: data.raio_max_km == null ? null : Number(data.raio_max_km),
    pedido_minimo_entrega: Number(data.pedido_minimo_entrega),
  } as ConfigEntrega;
}

export async function cotarEntrega(cfg: ConfigEntrega, entrada: EnderecoEntrada): Promise<ResultadoCotacao> {
  if (!cfg.entrega_ativa) return { ok: false, motivo: "desativada", mensagem: "Esta loja não faz entrega no momento." };
  if (cfg.loja_lat == null || cfg.loja_lng == null) {
    return { ok: false, motivo: "loja_sem_localizacao", mensagem: "A loja ainda não configurou a área de entrega." };
  }
  const endereco = await geocodificarEndereco(entrada);
  if (!endereco) {
    const mensagem = (await cepNaoExiste(entrada.cep)) ? "CEP não encontrado. Confira os números." : "Não conseguimos localizar esse endereço. Confira o CEP e o número.";
    return { ok: false, motivo: "cep_nao_encontrado", mensagem };
  }

  const km = Math.round(distanciaKm({ lat: cfg.loja_lat, lng: cfg.loja_lng }, { lat: endereco.lat, lng: endereco.lng }) * 100) / 100;

  // zona desenhada no mapa que cobre o endereço vence a faixa por distância
  const zona = zonaDoPonto(normalizarZonas(cfg.zonas_entrega), { lat: cfg.loja_lat, lng: cfg.loja_lng }, endereco.lat, endereco.lng);
  if (zona && "exclusao" in zona) {
    return { ok: false, motivo: "fora_da_area", mensagem: "Não entregamos nesse endereço." };
  }
  if (zona) {
    return {
      ok: true,
      distancia_km: km,
      taxa: zona.taxa,
      endereco,
      aproximado: endereco.precisao === "cep",
      acrescimo_min: cfg.entrega_acrescimo_min,
      pedido_minimo: zona.pedido_minimo ?? cfg.pedido_minimo_entrega,
      nome_faixa: zona.nome,
      tempo_estimado_min: zona.tempo_estimado_min ?? null,
    };
  }

  const faixas: FaixaEntrega[] = normalizarFaixas(cfg.faixas_entrega);
  const taxa = taxaPorDistancia(faixas, km, cfg.raio_max_km);
  if (taxa == null) {
    // alguns CEPs inexistentes ainda geocodificam longe: melhor dizer que o CEP está errado
    if (await cepNaoExiste(entrada.cep)) return { ok: false, motivo: "cep_nao_encontrado", mensagem: "CEP não encontrado. Confira os números." };
    return { ok: false, motivo: "fora_da_area", mensagem: `Esse endereço fica a ${km.toFixed(1).replace(".", ",")} km e está fora da área de entrega.` };
  }
  const faixa = faixaPorDistancia(faixas, km);
  return {
    ok: true,
    distancia_km: km,
    taxa,
    endereco,
    aproximado: endereco.precisao === "cep",
    acrescimo_min: cfg.entrega_acrescimo_min,
    pedido_minimo: minimoDaFaixa(faixa, cfg.pedido_minimo_entrega),
    nome_faixa: faixa?.nome ?? null,
    tempo_estimado_min: faixa?.tempo_estimado_min ?? null,
  };
}
