import { modoDemo } from "@/lib/mock/demo/modo";

export type RecuperacaoRegra = { ativa: boolean; dias: number; cupom_valor: number; minimo_produtos: number; mensagem: string };

const PADRAO: RecuperacaoRegra = { ativa: false, dias: 30, cupom_valor: 0, minimo_produtos: 0, mensagem: "Oi, {nome}! Faz tempo que você não pede com a gente." };

/** null = tabela indisponível. */
export async function getRecuperacao(lojaId: string): Promise<{ regra: RecuperacaoRegra; enviadas: number } | null> {
  if (modoDemo) return { regra: PADRAO, enviadas: 3 };
  const { createClient } = await import("@/lib/supabase/server");
  const db = await createClient();
  const [regra, envios] = await Promise.all([
    db.from("recuperacao_regras").select("ativa, dias, cupom_valor, minimo_produtos, mensagem").eq("loja_id", lojaId).maybeSingle(),
    db.from("recuperacao_envios").select("cliente_id", { count: "exact", head: true }).eq("loja_id", lojaId),
  ]);
  if (regra.error || envios.error) return null;
  const r = regra.data;
  return { regra: r ? { ...r, cupom_valor: Number(r.cupom_valor), minimo_produtos: Number(r.minimo_produtos) } : PADRAO, enviadas: envios.count ?? 0 };
}
