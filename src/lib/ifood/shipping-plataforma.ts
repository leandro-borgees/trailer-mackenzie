// Shipping "na plataforma": gravação do andamento no pedido do iFood. Só servidor (as regras puras estão em shipping-plataforma-regras.ts).
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { aplicarEfeito, type EfeitoPlataforma } from "./shipping-plataforma-regras";
import type { DadosIfoodPlataforma } from "./shipping-tipos";

/** Grava (junta) o andamento no pedido iFood que tem entregador pedido por nós. `false` = nenhum pedido nosso: o evento segue o fluxo normal. */
export async function aplicarEventoPlataforma(lojaId: string, orderId: string, ef: EfeitoPlataforma, quando: string | null): Promise<boolean> {
  const sr = createServiceRoleClient();
  const { data, error } = await sr
    .from("pedidos")
    .select("id, entrega_dados")
    .eq("loja_id", lojaId)
    .eq("origem", "ifood")
    .eq("origem_pedido_id", orderId)
    .not("entrega_dados->ifood_plataforma", "is", null)
    .maybeSingle();
  if (error) throw error;
  if (!data) return false;
  const dados = (data.entrega_dados ?? {}) as { ifood_plataforma?: DadosIfoodPlataforma };
  const novo = aplicarEfeito(dados.ifood_plataforma ?? {}, ef, quando ?? new Date().toISOString());
  const { error: erroGravar } = await sr.from("pedidos").update({ entrega_dados: { ...dados, ifood_plataforma: novo } }).eq("id", data.id);
  if (erroGravar) throw erroGravar;
  return true;
}

/** Junta campos ao registro (usado pelas ações do painel). */
export async function gravarPlataforma(lojaId: string, pedidoId: string, parcial: Partial<DadosIfoodPlataforma>): Promise<void> {
  const sr = createServiceRoleClient();
  const { data, error } = await sr.from("pedidos").select("entrega_dados").eq("id", pedidoId).eq("loja_id", lojaId).maybeSingle();
  if (error) throw error;
  const dados = ((data?.entrega_dados ?? {}) as { ifood_plataforma?: DadosIfoodPlataforma });
  const { error: erroGravar } = await sr
    .from("pedidos")
    .update({ entrega_dados: { ...dados, ifood_plataforma: { ...(dados.ifood_plataforma ?? {}), ...parcial, atualizado_em: new Date().toISOString() } } })
    .eq("id", pedidoId)
    .eq("loja_id", lojaId);
  if (erroGravar) throw erroGravar;
}
