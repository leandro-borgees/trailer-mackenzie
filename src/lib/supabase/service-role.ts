import { createClient as createSupabaseClient } from "@supabase/supabase-js";

/** Cliente com a service_role key — ignora RLS. Só pode ser usado em código
 * que roda no servidor (rotas de API, nunca em Client Component), e só pra
 * operações que o próprio usuário logado não teria permissão de fazer via
 * RLS — como o webhook de pagamento confirmando um pedido de qualquer
 * cliente, sem estar autenticado como esse cliente. */
export function createServiceRoleClient() {
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!chave) throw new Error("SUPABASE_SERVICE_ROLE_KEY não configurada.");

  return createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, chave, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
