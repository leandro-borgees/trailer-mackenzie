import { modoDemo } from "@/lib/mock/demo/modo";

export type CashbackRegra = { ativa: boolean; percentual: number };

/** null = tabela indisponível. */
export async function getCashbackRegra(lojaId: string): Promise<CashbackRegra | null> {
  if (modoDemo) return { ativa: true, percentual: 5 };
  const { createClient } = await import("@/lib/supabase/server");
  const { data, error } = await (await createClient()).from("cashback_regras").select("ativa, percentual").eq("loja_id", lojaId).maybeSingle();
  if (error) return null;
  return data ? { ativa: data.ativa, percentual: Number(data.percentual) } : { ativa: false, percentual: 5 };
}

/** Saldo do cliente logado; 0 quando não há. */
export async function getSaldoCashback(lojaId: string): Promise<number> {
  if (modoDemo) return 6.5;
  const { createClient } = await import("@/lib/supabase/server");
  const { data } = await (await createClient()).rpc("cashback_saldo", { p_loja_id: lojaId });
  return Number(data) || 0;
}
