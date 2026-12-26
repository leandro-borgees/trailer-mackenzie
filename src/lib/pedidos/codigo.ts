import { nomeOrigem } from "@/lib/integracoes/origens";
import type { Pedido } from "@/lib/types";

/** Número que se fala no balcão, sem o "#": o do canal (iFood etc.), o nosso número curto ou,
 * sem ele, o começo do id. */
export function numeroCurto(p: { id: string; numero?: number | null; origem?: string | null; origem_codigo?: string | null }): string {
  if (p.origem !== "proprio" && p.origem !== "balcao" && p.origem_codigo) return p.origem_codigo;
  return String(p.numero ?? p.id.slice(0, 8));
}

/** Código do pedido pra tela e comanda: "#1042" nos nossos,
 * "iFood #4821" nos do iFood (o código que o cliente e o entregador veem). */
export function codigoPedido(p: Pick<Pedido, "id" | "numero" | "origem" | "origem_codigo">): string {
  if (p.origem === "ifood") return `iFood #${numeroCurto(p)}`;
  if (p.origem && p.origem !== "proprio" && p.origem_codigo) return `${nomeOrigem(p.origem)} #${p.origem_codigo}`;
  return `#${numeroCurto(p)}`;
}

/** Número curto a partir do pedido embutido numa consulta (`pedidos(numero, origem, origem_codigo)`). */
export function codigoDoVinculo(pedidoId: string, pedido: unknown): string {
  return numeroCurto({ ...(pedido as { numero?: number; origem?: string; origem_codigo?: string } | null), id: pedidoId });
}
