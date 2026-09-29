export type StatusSaque = "solicitado" | "processando" | "concluido" | "rejeitado" | "cancelado";

export interface Saque {
  id: string;
  loja_id: string;
  valor: number;
  status: StatusSaque;
  observacao: string | null;
  criado_em: string;
  atualizado_em: string;
}

export async function getSaques(lojaId: string): Promise<Saque[]> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("saques")
    .select("*")
    .eq("loja_id", lojaId)
    .order("criado_em", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

// "Disponível pra saque" = valor líquido de tudo que já foi aprovado, menos
// o que já foi sacado ou está em fila (solicitado/processando). Provisório:
// quando a carteira digital existir (ver CLAUDE.md) isso deixa de ser um
// cálculo derivado das transações do gateway.
export async function getDisponivelParaSaque(lojaId: string): Promise<number> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const [{ data: transacoes, error: erroTransacoes }, { data: saques, error: erroSaques }] = await Promise.all([
    supabase.from("transacoes").select("valor_liquido").eq("loja_id", lojaId).neq("status", "cancelado"),
    supabase.from("saques").select("valor, status").eq("loja_id", lojaId),
  ]);
  if (erroTransacoes) throw erroTransacoes;
  if (erroSaques) throw erroSaques;

  const totalLiquido = (transacoes ?? []).reduce((s, t) => s + Number(t.valor_liquido), 0);
  const totalReservado = (saques ?? [])
    .filter((s) => s.status !== "cancelado" && s.status !== "rejeitado")
    .reduce((s, x) => s + Number(x.valor), 0);

  return totalLiquido - totalReservado;
}
