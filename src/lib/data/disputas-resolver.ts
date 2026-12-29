import type { Disputa } from "@/lib/types";
import { resolverItensDisputa, type ItemDisputaBruto, type PedidoItemParaResolucao } from "@/lib/ifood/disputa-itens";

/** Troca os ids brutos de `disputa.itens` (gravados pelo iFood) pelo nome do produto/opção, buscando em
 * pedido_itens. Mesma função serve o server e o client: só precisa de `.from().select().in()`. */
export async function resolverItensDaDisputa(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- aceita tanto o client do server quanto o do browser, cujos tipos de query não batem estruturalmente
  supabase: any,
  disputas: Disputa[],
): Promise<Disputa[]> {
  const comItens = disputas.filter((d) => Array.isArray(d.itens) && d.itens.length > 0 && d.pedido_id);
  if (comItens.length === 0) return disputas;

  const pedidoIds = [...new Set(comItens.map((d) => d.pedido_id as string))];
  const { data } = await supabase.from("pedido_itens").select("pedido_id, nome_produto_no_momento, origem_item_id, opcoes").in("pedido_id", pedidoIds);
  const linhas = (data ?? []) as { pedido_id: string; nome_produto_no_momento: string; origem_item_id: string | null; opcoes: PedidoItemParaResolucao["opcoes"] }[];

  const porPedido = new Map<string, PedidoItemParaResolucao[]>();
  for (const l of linhas) {
    const lista = porPedido.get(l.pedido_id) ?? [];
    lista.push({ nome_produto_no_momento: l.nome_produto_no_momento, origem_item_id: l.origem_item_id, opcoes: l.opcoes });
    porPedido.set(l.pedido_id, lista);
  }

  return disputas.map((d) => {
    if (!d.itens || !d.pedido_id) return d;
    return { ...d, itens: resolverItensDisputa(d.itens as unknown as ItemDisputaBruto[], porPedido.get(d.pedido_id) ?? []) };
  });
}
