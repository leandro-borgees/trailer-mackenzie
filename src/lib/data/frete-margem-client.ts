"use client";

// Análise de frete por faixa, custos de entrega e publicação da regra (migration 2026-12-21). Tudo passa pela RLS de admin da loja.
import { createClient } from "@/lib/supabase/client";
import type { CustoReferencia, PedidoEntregaBruto } from "@/lib/entrega/margem";

export interface DadosFrete {
  pedidos: PedidoEntregaBruto[];
  referencias: CustoReferencia[];
  /** faixas exatamente como estão no banco: é o que a publicação compara pra detectar edição simultânea */
  faixasBanco: unknown;
  minimoGeral: number;
}

export async function carregarFrete(lojaId: string, dias: number): Promise<DadosFrete> {
  const supabase = createClient();
  // folga de 10 min: o relógio do aparelho pode estar atrás do banco
  const ate = Date.now() + 10 * 60e3;
  const [a, r, c] = await Promise.all([
    supabase.rpc("entrega_analise", { p_loja_id: lojaId, p_de: new Date(ate - dias * 864e5).toISOString(), p_ate: new Date(ate).toISOString() }),
    supabase.from("entrega_custos_referencia").select("ate_km, custo").eq("loja_id", lojaId),
    supabase.from("loja_config").select("faixas_entrega, pedido_minimo_entrega").eq("loja_id", lojaId).single(),
  ]);
  const erro = a.error ?? r.error ?? c.error;
  if (erro) throw erro;
  return {
    pedidos: a.data as PedidoEntregaBruto[],
    referencias: r.data!.map((x) => ({ ate_km: Number(x.ate_km), custo: Number(x.custo) })),
    faixasBanco: c.data!.faixas_entrega,
    minimoGeral: Number(c.data!.pedido_minimo_entrega),
  };
}

export async function salvarReferencia(lojaId: string, ateKm: number, custo: number | null): Promise<void> {
  const t = createClient().from("entrega_custos_referencia");
  const { error } = custo === null ? await t.delete().eq("loja_id", lojaId).eq("ate_km", ateKm) : await t.upsert({ loja_id: lojaId, ate_km: ateKm, custo });
  if (error) throw error;
}

/** `minimo` null = a faixa volta a usar o pedido mínimo geral. */
export async function publicarFaixa(lojaId: string, ateKm: number, taxa: number, minimo: number | null, vistas: DadosFrete): Promise<void> {
  const { error } = await createClient().rpc("entrega_publicar_faixa", {
    p_loja_id: lojaId,
    p_ate_km: ateKm,
    p_taxa: taxa,
    p_minimo: minimo,
    p_faixas_vistas: vistas.faixasBanco,
    p_minimo_geral_visto: vistas.minimoGeral,
  });
  if (error) throw new Error(error.message);
}

export async function lerCustoEntrega(pedidoId: string): Promise<number | null> {
  const { data, error } = await createClient().from("pedido_entrega_custos").select("custo").eq("pedido_id", pedidoId).maybeSingle();
  if (error) throw error;
  return data ? Number(data.custo) : null;
}

/** `custo` null apaga o registro (volta a ficar pendente). */
export async function salvarCustoEntrega(lojaId: string, pedidoId: string, custo: number | null): Promise<void> {
  const t = createClient().from("pedido_entrega_custos");
  const { error } = custo === null ? await t.delete().eq("pedido_id", pedidoId) : await t.upsert({ pedido_id: pedidoId, loja_id: lojaId, custo, atualizado_em: new Date().toISOString() });
  if (error) throw error;
}
