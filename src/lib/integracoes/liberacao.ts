import { createServiceRoleClient } from "@/lib/supabase/service-role";

// "Adicionar outra loja" só pode aparecer quando o banco já aceita 2+ contas do mesmo canal na mesma loja
// (migration B). A migration B cria a função `integracao_multiplas_contas_ativas()`; antes dela, a chamada
// falha e o resultado é false. Assim uma versão nova do código, rodando num banco ainda sem a migration,
// nunca tenta criar a segunda conta.

let cache: { valor: boolean; ate: number } | null = null;

export async function multiplasContasLiberadas(): Promise<boolean> {
  if (cache && cache.ate > Date.now()) return cache.valor;
  let valor = false;
  try {
    const { data, error } = await createServiceRoleClient().rpc("integracao_multiplas_contas_ativas");
    valor = !error && data === true;
  } catch {
    valor = false;
  }
  cache = { valor, ate: Date.now() + (valor ? 300_000 : 30_000) };
  return valor;
}

export const MENSAGEM_SEGUNDA_CONTA_INDISPONIVEL =
  "Ainda não dá pra ligar uma segunda conta na mesma loja: a atualização do banco de dados está pendente.";

/** Nome curto da conta: sem espaços nas pontas, até 24 caracteres. Devolve null se for inválido. */
export function normalizarNomeCurto(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const limpo = valor.replace(/\s+/g, " ").trim();
  return limpo.length >= 1 && limpo.length <= 24 ? limpo : null;
}
