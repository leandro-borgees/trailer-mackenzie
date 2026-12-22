// Eventos de entrega do Shipping (pedido do site com entregador do iFood) aplicados ao pedido. Só servidor.
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import type { EnderecoNovo, EventoEntrega } from "./shipping-corpo";

/** O que gravar para cada evento. `estado` nulo = só junta dados (a RPC não mexe no estado nem no pedido). */
export function efeitoDoEvento(e: EventoEntrega, quando: string | null): { estado: string | null; dados: Record<string, unknown> } {
  switch (e.tipo) {
    case "motorista_atribuido":
      return { estado: "motorista_atribuido", dados: {} };
    case "codigo_entrega":
      return { estado: null, dados: e.codigo ? { codigo: e.codigo } : {} };
    case "em_transito":
      return { estado: "em_transito", dados: {} };
    case "concluida":
      return { estado: "concluida", dados: {} };
    case "cancelada":
    case "cancelamento_confirmado":
      return { estado: "cancelada", dados: {} };
    case "cancelamento_pedido":
      return { estado: "cancelando", dados: {} };
    case "cancelamento_falhou":
      return { estado: "cancelamento_falhou", dados: {} };
    case "endereco":
      // `enderecoPedidoEm` identifica A mudança pendente (chave de idempotência de aceitar/negar)
      return { estado: null, dados: e.etapa === "pedido" ? { endereco: "pedido", enderecoPedidoEm: quando ?? new Date().toISOString() } : { endereco: e.etapa } };
  }
}

/** Aplica o evento ao pedido do site dono daquela entrega. `false` = nenhum pedido nosso tem esse id (o evento é de outra coisa,
 * ex.: `CANCELLED` também é o nome completo do cancelamento de pedido comum): quem chamou segue o fluxo normal. */
export async function aplicarEventoEntrega(lojaId: string, shipId: string, e: EventoEntrega, quando: string | null): Promise<boolean> {
  const { estado, dados } = efeitoDoEvento(e, quando);
  const { data, error } = await createServiceRoleClient().rpc("entrega_ifood_aplicar", {
    p_loja_id: lojaId,
    p_ship_id: shipId,
    p_estado: estado,
    p_dados: dados,
    p_quando: quando,
  });
  if (error) throw error;
  if (data === null) return false;
  if (e.tipo === "endereco" && e.etapa === "aceito" && e.novo) await gravarEnderecoAceito(lojaId, shipId, e.novo);
  return true;
}

/** Mudança aceita: o pedido (painel, comanda, tela do cliente) passa a mostrar o endereço novo. */
async function gravarEnderecoAceito(lojaId: string, shipId: string, novo: EnderecoNovo) {
  const sr = createServiceRoleClient();
  const { data, error } = await sr.from("pedidos").select("id, endereco_entrega").eq("loja_id", lojaId).eq("entrega_dados->ifood->>id", shipId).limit(1);
  if (error) throw error;
  const pedido = data?.[0];
  if (!pedido) return;
  const { error: erroGravar } = await sr
    .from("pedidos")
    .update({ endereco_entrega: { ...(pedido.endereco_entrega as object | null), ...novo } })
    .eq("loja_id", lojaId)
    .eq("id", pedido.id);
  if (erroGravar) throw erroGravar;
}

/** Algum pedido do site tem esta entrega do iFood? O iFood também publica a entrega como pedido comum (PLACED, CONFIRMED... com
 * `salesChannel: POS` e o MESMO id): sem esta checagem o fluxo de pedidos importaria a entrega como um pedido duplicado do iFood. */
export async function entregaIfoodEhNossa(lojaId: string, shipId: string): Promise<boolean> {
  const { data, error } = await createServiceRoleClient()
    .from("pedidos")
    .select("id")
    .eq("loja_id", lojaId)
    .eq("entrega_dados->ifood->>id", shipId)
    .limit(1);
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}
