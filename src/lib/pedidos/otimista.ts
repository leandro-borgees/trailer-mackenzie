import type { PedidoAdmin, StatusPedido } from "@/lib/types";

/** Aceitar e marcar pronto aparecem na hora; o banco confirma em seguida. Nos canais de fora
 * (iFood, 99Food) o painel avisa o canal antes, e pedido a receber segue a regra do recebimento. */
export function podeAdiantar(p: Pick<PedidoAdmin, "origem" | "recebimento_pendente">, novo: StatusPedido): boolean {
  if (p.origem === "ifood" || p.origem === "99food" || p.recebimento_pendente) return false;
  return novo === "em_preparo" || novo === "finalizado";
}
