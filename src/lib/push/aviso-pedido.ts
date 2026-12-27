// Texto e destinatários do aviso de pedido novo ao lojista. Puro.
// Sem nome, telefone nem endereço: a notificação aparece na tela bloqueada.
import { formatDataHora, formatMoney } from "@/lib/format";
import { nomeOrigem, origemExibida } from "@/lib/integracoes/origens";
import { numeroCurto } from "@/lib/pedidos/codigo";

export type MotivoAviso = "novo" | "sem_estoque";

interface PedidoDoAviso {
  id: string;
  numero?: number | null;
  origem?: string | null;
  origem_codigo?: string | null;
  canal?: string | null;
  valor_total: number;
  origem_dados?: { agendado_para?: string | null } | null;
}

export function montarAviso(pedido: PedidoDoAviso, slug: string, motivo: MotivoAviso) {
  const numero = numeroCurto(pedido);
  const valor = formatMoney(Number(pedido.valor_total));
  const quando = pedido.origem_dados?.agendado_para;
  const marcado = quando ? ` · Agendado para ${formatDataHora(quando)}` : "";
  return {
    titulo: motivo === "novo" ? `Pedido novo #${numero}` : `Pedido #${numero} precisa de você`,
    corpo: motivo === "novo" ? `${nomeOrigem(origemExibida(pedido))} · ${valor}${marcado}` : `Pago, mas sem estoque · ${valor}`,
    url: `/l/${slug}/gestao/pedidos`,
    tag: `pedido-${pedido.id}`,
  };
}

export function aparelhosParaEnviar<T extends { user_id: string; endpoint: string }>(inscricoes: T[], admins: string[]): T[] {
  const podem = new Set(admins);
  const porAparelho = new Map<string, T>();
  for (const i of inscricoes) if (podem.has(i.user_id) && !porAparelho.has(i.endpoint)) porAparelho.set(i.endpoint, i);
  return [...porAparelho.values()];
}
