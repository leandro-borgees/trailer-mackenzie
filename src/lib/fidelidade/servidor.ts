// Aplica o cupom num pedido recém-criado, antes da cobrança. Só servidor.
import type { SupabaseClient } from "@supabase/supabase-js";

/** Se o desconto do banco não for o que o cliente viu, desfaz tudo e devolve o valor real (0 = sem cupom). */
export async function aplicarCupom(service: SupabaseClient, pedidoId: string, cupom: { id: string; desconto: number; codigo?: string }): Promise<{ ok: true } | { ok: false; desconto: number }> {
  const { data, error } = cupom.id === "cashback"
    ? await service.rpc("cashback_aplicar", { p_pedido_id: pedidoId })
    : cupom.codigo
    ? await service.rpc("cupom_codigo_aplicar", { p_pedido_id: pedidoId, p_codigo: String(cupom.codigo).slice(0, 20) })
    : await service.rpc("cupom_aplicar", { p_pedido_id: pedidoId, p_cupom_id: cupom.id });
  if (error) console.error("cupom_aplicar:", error.message);
  const real = error ? 0 : Number(data) || 0;
  if (real > 0 && Math.round(real * 100) === Math.round(Number(cupom.desconto) * 100)) return { ok: true };
  await service.rpc("cupom_soltar", { p_pedido_id: pedidoId });
  await service.rpc("estoque_liberar_reserva", { p_pedido_id: pedidoId });
  return { ok: false, desconto: real };
}

/** Cobrança que com certeza não aconteceu devolve o cupom; na dúvida ele fica preso no pedido. */
export function devolverCupom(cobranca: { ok: boolean; incerta?: boolean; resultado?: { tipo: string; status?: string } }): boolean {
  return cobranca.ok ? cobranca.resultado?.tipo === "cartao" && cobranca.resultado.status === "recusado" : !cobranca.incerta;
}
