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

/** Consulta os eventos novos de UMA loja, grava todos, confirma (ack) logo em
 * seguida e só então aplica no banco (com nova tentativa dos que falharam antes).
 * Tudo aqui é idempotente (PK em ifood_eventos, índice único em pedidos e
 * "do nothing" na RPC). */
export async function pollLoja(
  integracao: IntegracaoParaPolling,
): Promise<{ recebidos: number; erros: number; geraEventos: boolean }> {
  const { loja_id: lojaId, merchant_id: merchantId } = integracao;
  const supabase = createServiceRoleClient();

  const eventos =
    (await ifoodFetch<EventoIfood[] | undefined>(lojaId, "/events/v1.0/events:polling", {
      headers: { "x-polling-merchants": merchantId },
    })) ?? [];

  let erros = 0;

  // 1) Guarda TODOS os eventos recebidos (JSON cru) e confirma (ACK) já em seguida: a homologação do
  //    iFood exige ACK de tudo que veio no polling, logo após a requisição. Só deixa de confirmar o
  //    evento que não conseguimos gravar (ele volta no próximo polling).
  //    Duas idas ao banco no total (não duas por evento) pra o ACK sair o mais rápido possível, e cada
  //    id é confirmado uma única vez (a doc pede "ACK apenas uma vez por evento").
  const unicos = new Map<string, EventoIfood>();
  for (const evento of eventos) if (!unicos.has(evento.id)) unicos.set(evento.id, evento);
  const pendentes: EventoIfood[] = [];
  if (unicos.size > 0) {
    try {
      const ids = [...unicos.keys()];
      const { data: existentes, error: erroLeitura } = await supabase
        .from("ifood_eventos")
        .select("id, processado_em")
        .in("id", ids);
      if (erroLeitura) throw erroLeitura;

      const jaGravados = new Map((existentes ?? []).map((r) => [r.id as string, r.processado_em as string | null]));
      const novos = [...unicos.values()].filter((e) => !jaGravados.has(e.id));
      if (novos.length > 0) {
        const { error: erroGravacao } = await supabase.from("ifood_eventos").insert(
          novos.map((e) => ({
            id: e.id,
            loja_id: lojaId,
            pedido_origem_id: e.orderId ?? null,
            codigo: e.code,
            evento_json: e,
          })),
        );
        if (erroGravacao) throw erroGravacao;
      }
      for (const evento of unicos.values()) {
        if (!jaGravados.get(evento.id)) pendentes.push(evento);
      }
      // ACK em lotes de até 2000 ids (limite da doc).
      for (let i = 0; i < ids.length; i += 2000) {
        await ifoodPost(
          lojaId,
          "/events/v1.0/events/acknowledgment",
          ids.slice(i, i + 2000).map((id) => ({ id })),
        );
      }
    } catch (e) {
      // nada foi confirmado: os eventos voltam no próximo polling
      erros++;
      console.error("[ifood] não gravou os eventos (sem ACK)", e instanceof Error ? e.message : e);
    }
  }

  // 2) Eventos que falharam em ciclos anteriores (já confirmados, então o iFood não reenvia): tenta de
  //    novo, os mais antigos primeiro. O iFood guarda os eventos por 8 h, janela usada também aqui.
  const idsDoCiclo = new Set(eventos.map((e) => e.id));
  const { data: atrasados } = await supabase
    .from("ifood_eventos")
    .select("evento_json")
    .eq("loja_id", lojaId)
    .is("processado_em", null)
    .gte("recebido_em", new Date(Date.now() - 8 * 3600_000).toISOString())
    .order("recebido_em", { ascending: true })
    .limit(20);
  const fila = [
    ...((atrasados ?? []).map((r) => r.evento_json as EventoIfood | null).filter((e): e is EventoIfood => !!e && !idsDoCiclo.has(e.id))),
    ...pendentes,
  ];

  // 3) Processa.
  let geraEventos = false;
  for (const evento of fila) {
    try {
      await processarEvento(lojaId, integracao.auto_confirmar, evento);
      // a confirmação automática do PLC gera CFM (e o iFood gera DDCR): quem chamou pode pedir um polling extra.
      if (evento.code === "PLC" && integracao.auto_confirmar) geraEventos = true;
      await supabase.from("ifood_eventos").update({ processado_em: new Date().toISOString(), erro: null }).eq("id", evento.id);
    } catch (e) {
      erros++;
      const mensagem = e instanceof Error ? e.message : String(e);
      console.error("[ifood] evento falhou", evento.id, evento.code, mensagem);
      await supabase.from("ifood_eventos").update({ erro: mensagem.slice(0, 500) }).eq("id", evento.id);
    }
  }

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

  return { recebidos: eventos.length, erros, geraEventos };
}

/** Os eventos gerados por uma ação NOSSA (confirmar, pronto, despachar, cancelar) só seriam lidos no
 * ciclo seguinte, até ~30 s depois, e a homologação mede o tempo até o ACK. Este polling extra, poucos
 * segundos depois da ação, confirma esses eventos logo. É só um polling a mais: o de 30 s não muda. */
export const ATRASO_POLLING_EXTRA_MS = 3000;

export async function pollExtraDepoisDeAcao(lojaId: string): Promise<void> {
  await new Promise((r) => setTimeout(r, ATRASO_POLLING_EXTRA_MS));
  const supabase = createServiceRoleClient();
  const { data } = await supabase
    .from("loja_integracoes")
    .select("loja_id, merchant_id, auto_confirmar, sincronizar_aberto, interrupcao_id, interrupcao_ate")
    .eq("loja_id", lojaId)
    .eq("provedor", "ifood")
    .eq("status", "conectada")
    .not("merchant_id", "is", null)
    .maybeSingle();
  if (!data) return;
  try {
    await pollLoja(data as IntegracaoParaPolling);
  } catch (e) {
    // melhor esforço: o polling normal pega os eventos no próximo ciclo
    console.error("[ifood] polling extra falhou", lojaId, e instanceof Error ? e.message : e);
  }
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
    if (evento.code === "DSP") {
      // o iFood confirmou a saída: o pedido passa de Prontos pra Em entrega. Melhor esforço, nunca trava o evento.
      const { error: erroSaida } = await supabase.rpc("ifood_registrar_saida", {
        p_loja_id: lojaId,
        p_origem_pedido_id: evento.orderId,
        p_quando: evento.createdAt ?? null,
      });
      if (erroSaida) console.error("[ifood] não registrou a saída", evento.orderId, erroSaida.message);
    }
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
