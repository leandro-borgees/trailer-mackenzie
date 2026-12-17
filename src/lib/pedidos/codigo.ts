import { nomeOrigem } from "@/lib/integracoes/origens";
import type { Pedido } from "@/lib/types";

/** Código curto do pedido pra tela e comanda: "#ab154b94" nos nossos,
 * "iFood #4821" nos do iFood (o código que o cliente e o entregador veem). */
export function codigoPedido(p: Pick<Pedido, "id" | "origem" | "origem_codigo">): string {
  if (p.origem === "ifood") return `iFood #${p.origem_codigo ?? p.id.slice(0, 8)}`;
  if (p.origem && p.origem !== "proprio" && p.origem_codigo) return `${nomeOrigem(p.origem)} #${p.origem_codigo}`;
  return `#${p.id.slice(0, 8)}`;
}
