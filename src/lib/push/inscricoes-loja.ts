import { createServiceRoleClient } from "@/lib/supabase/service-role";

// SÓ SERVIDOR, e só DEPOIS de conferir `is_admin_da_loja(lojaId)`: usa service role, porque o RLS não
// deixa o lojista ler as inscrições dos clientes (e nem deve: endpoint e chaves não vão pro navegador).

export interface InscricaoPromocao {
  id: string;
  cliente_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Inscrições da loja que podem receber promoções e novidades: o cliente ligou as notificações e a
 * inscrição não é só de aviso do pedido. */
export async function inscricoesDePromocao(lojaId: string): Promise<InscricaoPromocao[]> {
  const servico = createServiceRoleClient();
  const { data, error } = await servico
    .from("push_subscriptions")
    .select("id, cliente_id, endpoint, p256dh, auth")
    .eq("loja_id", lojaId)
    .eq("avisos_pedido", false);
  if (error) throw error;
  if (!data || data.length === 0) return [];

  const { data: perfis, error: erroPerfis } = await servico
    .from("perfis")
    .select("id")
    .eq("notificacoes_cardapio", true)
    .in("id", [...new Set(data.map((i) => i.cliente_id))]);
  if (erroPerfis) throw erroPerfis;

  const habilitados = new Set((perfis ?? []).map((p) => p.id));
  return data.filter((i) => habilitados.has(i.cliente_id));
}

export async function removerInscricoesExpiradas(lojaId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await createServiceRoleClient().from("push_subscriptions").delete().eq("loja_id", lojaId).in("id", ids);
}
