// Leituras das telas gerenciais (só servidor). Toda consulta filtra por loja_id.
import { modoDemo, vazia } from "@/lib/mock/demo/modo";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { somarConsumo, type Lancamento, type MovimentoConsumo } from "@/lib/operacao/analise";

async function banco() {
  const { createClient } = await import("@/lib/supabase/server");
  return createClient();
}

/** Tabela que ainda não existe no banco (migration pendente). */
const semTabela = (e: { code?: string } | null) => e?.code === "42P01" || e?.code === "PGRST205";

export async function getCustosManuais(lojaId: string): Promise<Map<string, number>> {
  const saida = new Map<string, number>();
  if (modoDemo || !isSupabaseConfigured) return saida;
  const { data, error } = await (await banco()).from("produto_custos").select("produto_id, tamanho_nome, insumos, embalagem, outros").eq("loja_id", lojaId);
  if (error) console.error("produto_custos:", error.message);
  for (const c of data ?? []) saida.set(`${c.produto_id}|${c.tamanho_nome ?? ""}`, Number(c.insumos) + Number(c.embalagem ?? 0) + Number(c.outros ?? 0));
  return saida;
}

export interface Fornecedor {
  id: string;
  nome: string;
  contato: string | null;
  prazo_dias: number | null;
  ativo: boolean;
}

export interface Compra {
  id: string;
  fornecedor_id: string | null;
  data: string;
  referencia: string | null;
  status: "rascunho" | "recebida" | "cancelada";
  itens: { ingrediente_id: string | null; produto_id: string | null; quantidade: number; unidade: string; custo_total: number | null }[];
}

export interface DadosCompras {
  /** false = a migration de compras ainda não foi aplicada (ou a leitura falhou) */
  disponivel: boolean;
  fornecedores: Fornecedor[];
  compras: Compra[];
}

export async function getDadosCompras(lojaId: string): Promise<DadosCompras> {
  if (modoDemo) return { disponivel: true, ...(vazia(lojaId) ? { fornecedores: [], compras: [] } : (await import("@/lib/mock/demo/operacao")).demoCompras) };
  if (!isSupabaseConfigured) return { disponivel: false, fornecedores: [], compras: [] };
  const supabase = await banco();
  const [f, c] = await Promise.all([
    supabase.from("fornecedores").select("id, nome, contato, prazo_dias, ativo").eq("loja_id", lojaId).order("nome"),
    supabase
      .from("compras")
      .select("id, fornecedor_id, data, referencia, status, compra_itens(ingrediente_id, produto_id, quantidade, unidade, custo_total)")
      .eq("loja_id", lojaId)
      .order("data", { ascending: false })
      .order("criado_em", { ascending: false })
      .limit(100),
  ]);
  if (f.error || c.error) {
    if (!semTabela(f.error ?? c.error)) console.error("compras:", (f.error ?? c.error)!.message);
    return { disponivel: false, fornecedores: [], compras: [] };
  }
  return {
    disponivel: true,
    fornecedores: f.data as Fornecedor[],
    compras: c.data.map((x) => ({
      ...x,
      itens: x.compra_itens.map((i) => ({ ...i, quantidade: Number(i.quantidade), custo_total: i.custo_total === null ? null : Number(i.custo_total) })),
    })) as unknown as Compra[],
  };
}

export async function getLancamentos(lojaId: string): Promise<{ disponivel: boolean; lancamentos: Lancamento[] }> {
  if (modoDemo) return { disponivel: true, lancamentos: vazia(lojaId) ? [] : (await import("@/lib/mock/demo/operacao")).demoLancamentos() };
  if (!isSupabaseConfigured) return { disponivel: false, lancamentos: [] };
  const supabase = await banco();
  const linhas: Lancamento[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase
      .from("lancamentos")
      .select("id, tipo, categoria, descricao, valor, vencimento, pago_em, cancelado_em, compra_id")
      .eq("loja_id", lojaId)
      .order("vencimento", { ascending: false })
      .order("id")
      .range(de, de + 999);
    if (error) {
      if (!semTabela(error)) console.error("lancamentos:", error.message);
      return { disponivel: false, lancamentos: [] };
    }
    linhas.push(...data.map((l) => ({ ...l, valor: Number(l.valor) })) as Lancamento[]);
    if (data.length < 1000) return { disponivel: true, lancamentos: linhas };
  }
}

export interface Consumo {
  /** unidade base do ingrediente ou unidades do produto, por id */
  porItem: Map<string, number>;
  perdas: Map<string, number>;
}

/** Vendas e perdas registradas nas movimentações dos últimos `dias`. */
export async function getConsumo(lojaId: string, dias = 15): Promise<Consumo> {
  const porItem = new Map<string, number>();
  const perdas = new Map<string, number>();
  if (modoDemo) return vazia(lojaId) ? { porItem, perdas } : (await import("@/lib/mock/demo/operacao")).demoConsumo();
  if (!isSupabaseConfigured) return { porItem, perdas };
  const supabase = await banco();
  const desde = new Date(Date.now() - dias * 86_400_000).toISOString();
  const movimentos: MovimentoConsumo[] = [];
  for (const [tabela, coluna] of [["ingrediente_movimentos", "ingrediente_id"], ["estoque_movimentos", "produto_id"]] as const) {
    for (let de = 0; ; de += 1000) {
      const { data, error } = await supabase.from(tabela).select(`${coluna}, tipo, delta, pedido_id`).eq("loja_id", lojaId).in("tipo", ["venda", "perda", "retorno"]).gte("criado_em", desde).order("id").range(de, de + 999);
      if (error) {
        console.error(tabela, error.message);
        break;
      }
      for (const m of data as unknown as Record<string, string | number | null>[]) {
        movimentos.push({ item: String(m[coluna]), tipo: String(m.tipo), delta: Number(m.delta), pedidoId: m.pedido_id as string | null });
      }
      if (data.length < 1000) break;
    }
  }
  return somarConsumo(movimentos);
}

/** CMV registrado na venda (custo dos itens gravado no momento) entre duas datas. */
export async function getCustoRegistrado(lojaId: string, de: string, ate: string): Promise<{ total: number; itens: number }> {
  if (modoDemo) return vazia(lojaId) ? { total: 0, itens: 0 } : { total: 412.6, itens: 38 };
  if (!isSupabaseConfigured) return { total: 0, itens: 0 };
  const supabase = await banco();
  let total = 0;
  let itens = 0;
  for (let ini = 0; ; ini += 1000) {
    const { data, error } = await supabase
      .from("pedido_item_custos")
      .select("custo_unitario, pedido_itens!inner(quantidade), pedidos!inner(status, criado_em)")
      .eq("loja_id", lojaId)
      .in("pedidos.status", ["recebido", "em_preparo", "finalizado", "retirado"])
      .gte("pedidos.criado_em", de)
      .lt("pedidos.criado_em", ate)
      .order("pedido_item_id")
      .range(ini, ini + 999);
    if (error) {
      console.error("pedido_item_custos:", error.message);
      break;
    }
    for (const c of data as unknown as { custo_unitario: number; pedido_itens: { quantidade: number } }[]) {
      total += Number(c.custo_unitario) * c.pedido_itens.quantidade;
      itens += c.pedido_itens.quantidade;
    }
    if (data.length < 1000) break;
  }
  return { total, itens };
}

/** Custo unitário gravado na venda, por item de pedido. Item sem custo simplesmente não aparece. */
export async function getCustosPorItem(lojaId: string, desde: string): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  if (!isSupabaseConfigured) return m;
  const supabase = await banco();
  for (let ini = 0; ; ini += 1000) {
    const { data, error } = await supabase
      .from("pedido_item_custos")
      .select("pedido_item_id, custo_unitario, pedidos!inner(criado_em)")
      .eq("loja_id", lojaId)
      .gte("pedidos.criado_em", desde)
      .order("pedido_item_id")
      .range(ini, ini + 999);
    if (error) {
      console.error("pedido_item_custos:", error.message);
      break;
    }
    for (const c of data) m.set(c.pedido_item_id as string, Number(c.custo_unitario));
    if (data.length < 1000) break;
  }
  return m;
}

export interface ProdutoEstacao {
  id: string;
  nome: string;
  estacao: string | null;
}

export async function getEstacoes(lojaId: string): Promise<ProdutoEstacao[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await (await banco()).from("produtos").select("id, nome, estacao").eq("loja_id", lojaId).eq("ativo", true).order("nome");
  if (error) {
    console.error("estacoes:", error.message);
    return [];
  }
  return data as ProdutoEstacao[];
}

/** Taxas conhecidas e custo real de entrega por pedido. Taxa ausente fica `null`, nunca zero. */
export async function getCustosDoPedido(lojaId: string, desde: string): Promise<{ taxas: Map<string, number | null>; entregas: Map<string, number> }> {
  const taxas = new Map<string, number | null>();
  const entregas = new Map<string, number>();
  if (!isSupabaseConfigured) return { taxas, entregas };
  const supabase = await banco();
  for (let ini = 0; ; ini += 1000) {
    const { data, error } = await supabase.from("transacoes").select("pedido_id, taxa_gateway, comissao_plataforma, taxa_pendente").eq("loja_id", lojaId).gte("criado_em", desde).order("pedido_id").range(ini, ini + 999);
    if (error) {
      console.error("transacoes:", error.message);
      break;
    }
    for (const t of data) taxas.set(t.pedido_id as string, t.taxa_pendente ? null : Number(t.taxa_gateway ?? 0) + Number(t.comissao_plataforma ?? 0));
    if (data.length < 1000) break;
  }
  const { data, error } = await supabase.from("pedido_entrega_custos").select("pedido_id, custo, pedidos!inner(criado_em)").eq("loja_id", lojaId).gte("pedidos.criado_em", desde).limit(1000);
  if (error) console.error("pedido_entrega_custos:", error.message);
  for (const c of data ?? []) entregas.set(c.pedido_id as string, Number(c.custo));
  return { taxas, entregas };
}

/** Posição da loja e última posição dos entregadores que estão na rua. */
export async function getPosicoesEntrega(lojaId: string, emRota: string[]) {
  type Pos = { lat: number; lng: number; atualizado_em: string };
  const nada = { loja: null as { lat: number; lng: number } | null, entregadores: new Map<string, Pos>() };
  if (!isSupabaseConfigured) {
    // demonstração: a loja e um entregador na única entrega em rota
    if (modoDemo && !vazia(lojaId)) {
      nada.loja = { lat: -23.5329, lng: -46.7493 };
      if (emRota.includes("c9778448")) nada.entregadores.set("c9778448", { lat: -23.5362, lng: -46.7446, atualizado_em: new Date(Date.now() - 12_000).toISOString() });
    }
    return nada;
  }
  const supabase = await banco();
  const [config, rastreio] = await Promise.all([
    supabase.from("loja_config").select("loja_lat, loja_lng").eq("loja_id", lojaId).maybeSingle(),
    emRota.length ? supabase.from("entrega_rastreio").select("pedido_id, lat, lng, atualizado_em").in("pedido_id", emRota) : Promise.resolve({ data: [], error: null }),
  ]);
  if (config.data?.loja_lat != null && config.data.loja_lng != null) nada.loja = { lat: Number(config.data.loja_lat), lng: Number(config.data.loja_lng) };
  for (const r of rastreio.data ?? []) nada.entregadores.set(r.pedido_id as string, { lat: Number(r.lat), lng: Number(r.lng), atualizado_em: r.atualizado_em as string });
  return nada;
}

/** Problemas registrados pelo entregador no link. Sem a tabela (migration pendente), vazio. */
export async function getOcorrenciasEntrega(ids: string[]): Promise<Record<string, string[]>> {
  if (!isSupabaseConfigured || ids.length === 0) return {};
  const supabase = await banco();
  const { data } = await supabase.from("entrega_ocorrencias").select("pedido_id, motivo").in("pedido_id", ids);
  const saida: Record<string, string[]> = {};
  for (const r of data ?? []) (saida[r.pedido_id as string] ??= []).push(r.motivo as string);
  return saida;
}
