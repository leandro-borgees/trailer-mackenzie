import { modoDemo } from "@/lib/mock/demo/modo";

export type Regra = { ativa: boolean; pedidos: number; dias: number; valor: number; validade_dias: number; minimo_produtos: number };
export const REGRA_PADRAO: Regra = { ativa: false, pedidos: 5, dias: 30, valor: 25, validade_dias: 30, minimo_produtos: 30 };
export type DadosFidelidade = { regra: Regra; emitidos: number; usados: number; desconto: number };

/** null = as tabelas ainda não existem. */
export async function getFidelidade(lojaId: string): Promise<DadosFidelidade | null> {
  if (modoDemo) return { regra: REGRA_PADRAO, emitidos: 0, usados: 0, desconto: 0 };
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const [regra, cupons] = await Promise.all([
    supabase.from("fidelidade_regras").select("ativa, pedidos, dias, valor, validade_dias, minimo_produtos").eq("loja_id", lojaId).maybeSingle(),
    supabase.from("cupons").select("pedidos(status, cupom_desconto)").eq("loja_id", lojaId).eq("origem", "fidelidade"),
  ]);
  if (regra.error || cupons.error) {
    console.error("fidelidade:", regra.error?.message ?? cupons.error?.message);
    return null;
  }
  const lista = (cupons.data ?? []) as unknown as { pedidos: { status: string; cupom_desconto: number } | null }[];
  const usados = lista.filter((c) => c.pedidos && !["cancelado", "aguardando_pagamento"].includes(c.pedidos.status));
  return {
    regra: regra.data ? { ...regra.data, valor: Number(regra.data.valor), minimo_produtos: Number(regra.data.minimo_produtos) } : REGRA_PADRAO,
    emitidos: lista.length,
    usados: usados.length,
    desconto: usados.reduce((s, c) => s + Number(c.pedidos!.cupom_desconto), 0),
  };
}
