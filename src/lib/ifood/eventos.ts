import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { confirmarPedido } from "./acoes";
import { ifoodFetch, ifoodPost } from "./client";
import { mapearPedidoIfood } from "./pedido-mapper";
import { acaoDoEvento } from "./status-map";
import { mapearDisputa, mapearFechamento } from "./disputa-mapper";
import { reconciliarAberto } from "./loja-aberta";
import { moduloIfoodAtivo } from "./modulos";

interface EventoIfood {
  id: string;
  code: string;
  orderId?: string;
  merchantId?: string;
  createdAt?: string;
  metadata?: Record<string, unknown>;
}

export interface IntegracaoParaPolling {
  loja_id: string;
  merchant_id: string;
  auto_confirmar: boolean;
  sincronizar_aberto: boolean;
  interrupcao_id: string | null;
  interrupcao_ate: string | null;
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

  // loja aberta/fechada: falha aqui não atrapalha os pedidos, só aparece na tela.
  let erroAberto: string | null = null;
  try {
    // precisa do módulo Merchant liberado; sem ele o polling de pedidos segue normal
    if (moduloIfoodAtivo("merchant")) await reconciliarAberto(integracao);
  } catch (e) {
    console.error("[ifood] não sincronizou aberto/fechado", lojaId, e);
    erroAberto = "Não foi possível sincronizar aberto/fechado com o iFood.";
  }

  await supabase
    .from("loja_integracoes")
    .update({
      ultimo_polling_em: new Date().toISOString(),
      ultimo_erro: erros > 0 ? "Alguns eventos do iFood falharam. Veja os logs." : erroAberto,
    })
    .eq("loja_id", lojaId)
    .eq("provedor", "ifood");

  return { recebidos: eventos.length, erros };
}

async function processarEvento(lojaId: string, autoConfirmar: boolean, evento: EventoIfood) {
  const supabase = createServiceRoleClient();
  const acao = acaoDoEvento(evento.code);
  if (acao.tipo === "ignorar") return;

  // negociação de cancelamento (handshake)
  if (acao.tipo === "disputa") {
    const disputa = mapearDisputa(evento);
    if (!disputa) throw new Error("Evento de disputa em formato inesperado.");
    const { error } = await supabase.rpc("ifood_registrar_disputa", {
      p_loja_id: lojaId,
      p_disputa_id: disputa.disputa_id,
      p_pedido_origem_id: disputa.pedido_origem_id,
      p_acao: disputa.acao,
      p_tipo: disputa.tipo,
      p_mensagem: disputa.mensagem,
      p_expira_em: disputa.expira_em,
      p_acao_timeout: disputa.acao_timeout,
      p_alternativas: disputa.alternativas,
    });
    if (error) throw error;
    return;
  }
  if (acao.tipo === "disputa_fim") {
    const fechamento = mapearFechamento(evento);
    if (!fechamento) throw new Error("Evento de fechamento de disputa em formato inesperado.");
    const { error } = await supabase.rpc("ifood_fechar_disputa", {
      p_loja_id: lojaId,
      p_disputa_id: fechamento.disputa_id,
      p_status: fechamento.status,
    });
    if (error) throw error;
    return;
  }

  if (!evento.orderId) return;

  if (acao.tipo === "status") {
    const { error } = await supabase.rpc("ifood_atualizar_status", {
      p_loja_id: lojaId,
      p_origem_pedido_id: evento.orderId,
      p_status: acao.status,
    });
    if (error) throw error;
    if (acao.status === "cancelado") await guardarMotivoCancelamento(lojaId, evento);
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

/** Guarda quem cancelou e por quê (metadata do evento CAN) em origem_dados, pra
 * aparecer no painel. Falha aqui não deve travar o evento: só loga. */
async function guardarMotivoCancelamento(lojaId: string, evento: EventoIfood) {
  try {
    const meta = evento.metadata ?? {};
    const origem = typeof meta.CANCEL_ORIGIN === "string" ? meta.CANCEL_ORIGIN : null;
    const motivo =
      (typeof meta.CANCEL_REASON === "string" && meta.CANCEL_REASON) ||
      (typeof meta.CANCEL_CODE_DESCRIPTION === "string" && meta.CANCEL_CODE_DESCRIPTION) ||
      null;
    if (!origem && !motivo) return;

    const supabase = createServiceRoleClient();
    const { data } = await supabase
      .from("pedidos")
      .select("id, origem_dados")
      .eq("loja_id", lojaId)
      .eq("origem", "ifood")
      .eq("origem_pedido_id", evento.orderId!)
      .maybeSingle();
    if (!data) return;
    await supabase
      .from("pedidos")
      .update({ origem_dados: { ...((data.origem_dados as object) ?? {}), cancelamento: { origem, motivo } } })
      .eq("id", data.id);
  } catch (e) {
    console.error("[ifood] não guardou o motivo do cancelamento", e);
  }
}
