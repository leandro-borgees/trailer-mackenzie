// Função pura, sem dependência de Supabase — num arquivo separado de
// clientes-admin.ts (que importa @/lib/supabase/server) pra poder ser
// importada de componentes client sem puxar next/headers pro bundle.
import type { ClienteAdmin } from "./clientes-admin";

/** "Ativo" pediu nos últimos 30 dias, "Novo" é o primeiro pedido nos
 * últimos 7 dias, o resto é "Inativo". Calculado aqui em vez de guardado,
 * pra não desatualizar sozinho. */
export function statusCliente(c: Pick<ClienteAdmin, "primeiro_pedido_em" | "ultimo_pedido_em">): "Ativo" | "Novo" | "Inativo" {
  const agora = Date.now();
  const diasDesdeUltimo = (agora - new Date(c.ultimo_pedido_em).getTime()) / 86_400_000;
  const diasDesdePrimeiro = (agora - new Date(c.primeiro_pedido_em).getTime()) / 86_400_000;
  if (diasDesdePrimeiro <= 7) return "Novo";
  if (diasDesdeUltimo <= 30) return "Ativo";
  return "Inativo";
}
