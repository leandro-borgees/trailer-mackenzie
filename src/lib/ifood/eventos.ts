import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { confirmarPedido } from "./acoes";
import { ifoodFetch, ifoodPost } from "./client";
import { mapearPedidoIfood } from "./pedido-mapper";
import { acaoDoEvento } from "./status-map";

interface EventoIfood {
  id: string;
  code: string;
  orderId?: string;
  merchantId?: string;
  createdAt?: string;
}

export interface IntegracaoParaPolling {
  loja_id: string;
  merchant_id: string;
  auto_confirmar: boolean;
}

/** Consulta os eventos novos de UMA loja, aplica no banco e confirma (ack) só
 * o que foi processado. Evento não confirmado volta no próximo polling, então
 * tudo aqui é idempotente (PK em ifood_eventos, índice único em pedidos e
 * "do nothing" na RPC). */
export async function pollLoja(integracao: IntegracaoParaPolling): Promise<{ recebidos: number; erros: number }> {
  const { loja_id: lojaId, merchant_id: merchantId } = integracao;
  const supabase = createServiceRoleClient();

  const eventos =
    (await ifoodFetch<EventoIfood[] | undefined>(lojaId, "/events/v1.0/events:polling", {
      headers: { "x-polling-merchants": merchantId },
    })) ?? [];

  const confirmar: { id: string }[] = [];
  let erros = 0;

  for (const evento of eventos) {
    try {
      const { data: registro } = await supabase.from("ifood_eventos").select("processado_em").eq("id", evento.id).maybeSingle();

      if (!registro) {
        await supabase.from("ifood_eventos").insert({
          id: evento.id,
          loja_id: lojaId,
          pedido_origem_id: evento.orderId ?? null,
          codigo: evento.code,
          evento_json: evento,
        });
      }

      if (!registro?.processado_em) await processarEvento(lojaId, integracao.auto_confirmar, evento);

      await supabase.from("ifood_eventos").update({ processado_em: new Date().toISOString(), erro: null }).eq("id", evento.id);
      confirmar.push({ id: evento.id });
    } catch (e) {
      erros++;
      const mensagem = e instanceof Error ? e.message : String(e);
      console.error("[ifood] evento falhou", evento.id, evento.code, mensagem);
      await supabase.from("ifood_eventos").update({ erro: mensagem.slice(0, 500) }).eq("id", evento.id);
    }
  }

  if (confirmar.length > 0) await ifoodPost(lojaId, "/events/v1.0/events/acknowledgment", confirmar);

  await supabase
    .from("loja_integracoes")
    .update({
      ultimo_polling_em: new Date().toISOString(),
      ultimo_erro: erros > 0 ? "Alguns eventos do iFood falharam. Veja os logs." : null,
    })
    .eq("loja_id", lojaId)
    .eq("provedor", "ifood");

  return { recebidos: eventos.length, erros };
}

async function processarEvento(lojaId: string, autoConfirmar: boolean, evento: EventoIfood) {
  const supabase = createServiceRoleClient();
  const acao = acaoDoEvento(evento.code);
  if (acao.tipo === "ignorar" || !evento.orderId) return;

  if (acao.tipo === "status") {
    const { error } = await supabase.rpc("ifood_atualizar_status", {
      p_loja_id: lojaId,
      p_origem_pedido_id: evento.orderId,
      p_status: acao.status,
    });
    if (error) throw error;
    return;
  }

  // PLC: busca o pedido completo, guarda o JSON cru (depuração) e registra.
  const pedidoJson = await ifoodFetch<unknown>(lojaId, `/order/v1.0/orders/${evento.orderId}`);
  await supabase.from("ifood_eventos").update({ pedido_json: pedidoJson }).eq("id", evento.id);

  const pedido = mapearPedidoIfood(pedidoJson);
  if (!pedido) throw new Error("Pedido do iFood em formato inesperado.");

  const { error } = await supabase.rpc("ifood_registrar_pedido", {
    p_loja_id: lojaId,
    p_origem_pedido_id: pedido.origem_pedido_id,
    p_codigo: pedido.codigo,
    p_valor_total: pedido.valor_total,
    p_nome: pedido.nome,
    p_celular: pedido.celular,
    p_dados: pedido.dados,
    p_itens: pedido.itens,
    p_criado_em: pedido.criado_em ?? new Date().toISOString(),
  });
  if (error) throw error;

  // o iFood cancela sozinho um pedido não confirmado em poucos minutos.
  if (autoConfirmar) await confirmarPedido(lojaId, evento.orderId);
}
