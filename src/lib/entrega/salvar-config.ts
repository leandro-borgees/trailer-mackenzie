import type { SupabaseClient } from "@supabase/supabase-js";
import { geocodificarEndereco } from "@/lib/entrega/geocodificar";
import { normalizarFaixas, validarFaixas } from "@/lib/entrega/faixas";
import { normalizarZonas, validarZonas } from "@/lib/entrega/zonas";

export interface EntradaConfigEntrega {
  ativa?: boolean;
  modo?: string;
  raioMaxKm?: number | null;
  faixas?: unknown;
  /** áreas desenhadas no mapa (opcional); junto com faixas, zonas vencem quando o endereço cai dentro */
  zonas?: unknown;
  pedidoMinimo?: number;
  acrescimoMin?: number;
  /** cenários (pré-configurações) salvos: [{nome, zonas}], trocados em 1 clique no editor */
  cenarios?: unknown;
  /** desfaz a última publicação de áreas: troca zonas_entrega pelo snapshot anterior, ignora `zonas` */
  desfazerZonas?: boolean;
  /** o que estava na tela ao abrir: se a regra mudou no banco desde então, o save é recusado */
  visto?: { faixas: unknown; pedidoMinimo: number };
}

interface CenarioEntrega {
  nome: string;
  zonas: ReturnType<typeof normalizarZonas>;
}

function normalizarCenarios(bruto: unknown): CenarioEntrega[] {
  if (!Array.isArray(bruto)) return [];
  return bruto
    .map((c): CenarioEntrega | null => {
      if (!c || typeof c !== "object") return null;
      const o = c as Record<string, unknown>;
      const nome = typeof o.nome === "string" ? o.nome.trim().slice(0, 60) : "";
      if (!nome) return null;
      return { nome, zonas: normalizarZonas(o.zonas) };
    })
    .filter((c): c is CenarioEntrega => c !== null)
    .slice(0, 10);
}

export type ResultadoConfigEntrega =
  | { ok: true; aviso: string | null; zonas?: ReturnType<typeof normalizarZonas>; zonasAnterior?: ReturnType<typeof normalizarZonas>; cenarios?: CenarioEntrega[] }
  | { ok: false; status: number; error: string };

/** Valida e grava as regras de entrega da loja (usado pela tela de Configurações e pelo Assistente).
 * Roda no servidor porque a localização da loja sai do CEP cadastrado. Quem chama já conferiu
 * que o usuário administra `lojaId`; `supabase` é o client da sessão (o update passa pela RLS). */
export async function salvarConfigEntrega(
  supabase: SupabaseClient,
  lojaId: string,
  c: EntradaConfigEntrega,
): Promise<ResultadoConfigEntrega> {
  const erro = (status: number, error: string) => ({ ok: false as const, status, error });

  if (c.modo && c.modo !== "propria") {
    return erro(400, "Entrega parceira ainda não está disponível. Use a entrega própria.");
  }

  const faixas = normalizarFaixas(c.faixas);
  const cenarios = normalizarCenarios(c.cenarios);

  // snapshot de 1 nível pra "Desfazer a última publicação" (histórico simples, pedido do dono):
  // cada salvamento guarda o zonas_entrega de ANTES em zonas_entrega_anterior; desfazer troca os dois.
  const { data: antes } = await supabase.from("loja_config").select("zonas_entrega, zonas_entrega_anterior").eq("loja_id", lojaId).maybeSingle();
  const zonasAtuais = normalizarZonas(antes?.zonas_entrega);
  const zonasAnteriores = normalizarZonas(antes?.zonas_entrega_anterior);
  const zonas = c.desfazerZonas ? zonasAnteriores : normalizarZonas(c.zonas);
  const novaAnterior = zonasAtuais;
  const raio = c.raioMaxKm == null || c.raioMaxKm === 0 ? null : Number(c.raioMaxKm);
  const pedidoMinimo = Number(c.pedidoMinimo ?? 0);
  const acrescimo = Math.round(Number(c.acrescimoMin ?? 20));
  if (raio != null && !(raio > 0 && raio <= 200)) return erro(400, "Raio máximo inválido.");
  if (!(pedidoMinimo >= 0 && pedidoMinimo <= 10000)) return erro(400, "Pedido mínimo inválido.");
  if (!(acrescimo >= 0 && acrescimo <= 240)) return erro(400, "Acréscimo de tempo inválido.");

  if (c.visto) {
    const { data: atual, error: erroAtual } = await supabase.from("loja_config").select("faixas_entrega, pedido_minimo_entrega").eq("loja_id", lojaId).maybeSingle();
    if (erroAtual) return erro(500, erroAtual.message);
    const agora = JSON.stringify([normalizarFaixas(atual?.faixas_entrega), Number(atual?.pedido_minimo_entrega ?? 0)]);
    if (agora !== JSON.stringify([normalizarFaixas(c.visto.faixas), Number(c.visto.pedidoMinimo)])) {
      return erro(409, "As regras de entrega foram alteradas em outra tela. Recarregue a página antes de salvar.");
    }
  }

  let aviso: string | null = null;
  const campos: Record<string, unknown> = {
    entrega_ativa: !!c.ativa,
    entrega_modo: "propria",
    entrega_parceira: null,
    raio_max_km: raio,
    faixas_entrega: faixas,
    zonas_entrega: zonas,
    zonas_entrega_anterior: novaAnterior,
    pedido_minimo_entrega: pedidoMinimo,
    entrega_acrescimo_min: acrescimo,
  };
  if (c.cenarios !== undefined) campos.zonas_entrega_cenarios = cenarios;

  if (c.ativa) {
    if (faixas.length === 0 && zonas.length === 0) return erro(400, "Cadastre pelo menos uma faixa de distância ou desenhe uma área no mapa.");
    if (faixas.length > 0) {
      const erroFaixas = validarFaixas(faixas);
      if (erroFaixas) return erro(400, erroFaixas);
    }
    if (zonas.length > 0) {
      const erroZonas = validarZonas(zonas);
      if (erroZonas) return erro(400, erroZonas);
    }

    // a localização da loja vem do CEP do endereço cadastrado em Configurações
    const { data: cfg, error: erroCfg } = await supabase
      .from("loja_config")
      .select("endereco_cep, endereco_logradouro, endereco_numero, endereco_bairro, endereco_cidade, endereco_uf")
      .eq("loja_id", lojaId)
      .maybeSingle();
    if (erroCfg) return erro(500, erroCfg.message);
    if (!cfg?.endereco_cep) {
      return erro(400, "Cadastre o CEP do endereço da loja (painel acima) antes de ligar a entrega.");
    }
    const local = await geocodificarEndereco({
      cep: cfg.endereco_cep,
      logradouro: cfg.endereco_logradouro ?? undefined,
      numero: cfg.endereco_numero ?? undefined,
      bairro: cfg.endereco_bairro ?? undefined,
      cidade: cfg.endereco_cidade ?? undefined,
      uf: cfg.endereco_uf ?? undefined,
    });
    if (!local) {
      return erro(422, "Não conseguimos localizar o endereço da loja. Confira o CEP, a rua e a cidade e tente de novo.");
    }
    campos.loja_lat = local.lat;
    campos.loja_lng = local.lng;
    aviso =
      local.precisao === "cep"
        ? "Atenção: não achamos a rua no mapa; usamos a coordenada do CEP, que pode ser o centro da cidade e deixar as taxas imprecisas."
        : null;
  }

  const { error } = await supabase.from("loja_config").update(campos).eq("loja_id", lojaId);
  if (error) return erro(500, error.message);
  return { ok: true, aviso, zonas, zonasAnterior: novaAnterior, cenarios: c.cenarios !== undefined ? cenarios : undefined };
}

/** Só o acréscimo de tempo (minutos): a tela simplificada do operador (gestor de
 * pedidos, pedido do dono em 31/12/2026) mexe só nesse campo, sem tocar nas demais
 * regras de entrega (faixas, zonas, raio) que essa tela não mostra. */
export async function salvarAcrescimoEntrega(supabase: SupabaseClient, lojaId: string, minutos: number): Promise<ResultadoConfigEntrega> {
  const acrescimo = Math.round(Number(minutos));
  if (!(acrescimo >= 0 && acrescimo <= 240)) return { ok: false, status: 400, error: "Acréscimo de tempo inválido." };
  const { error } = await supabase.from("loja_config").update({ entrega_acrescimo_min: acrescimo }).eq("loja_id", lojaId);
  if (error) return { ok: false, status: 500, error: error.message };
  return { ok: true, aviso: null };
}
