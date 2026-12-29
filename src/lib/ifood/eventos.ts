import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { comoConexaoId, type ConexaoId } from "@/lib/integracoes/conexoes";
import { confirmarPedido } from "./acoes";
import { ifoodFetch, ifoodFetchDaAutorizacao, ifoodPostDaAutorizacao } from "./client";
import { mapearPedidoIfood } from "./pedido-mapper";
import { acaoDoEvento } from "./status-map";
import { mapearDisputa, mapearFechamento } from "./disputa-mapper";
import { reconciliarAberto } from "./loja-aberta";
import { moduloIfoodAtivo } from "./modulos";
import { classificarEventoEntrega } from "./shipping-corpo";
import { aplicarEventoEntrega, entregaIfoodEhNossa } from "./shipping-eventos";
import { aplicarEventoPlataforma } from "./shipping-plataforma";
import { classificarEventoPlataforma } from "./shipping-plataforma-regras";

interface EventoIfood {
  id: string;
  code: string;
  fullCode?: string;
  orderId?: string;
  merchantId?: string;
  createdAt?: string;
  metadata?: Record<string, unknown>;
}

/** Uma conta (loja do iFood) conectada, como o polling a enxerga. */
export interface ContaParaPolling {
  id: ConexaoId;
  loja_id: string;
  merchant_id: string;
  auto_confirmar: boolean;
  sincronizar_aberto: boolean;
  interrupcao_id: string | null;
  interrupcao_ate: string | null;
}

/** Contas que dividem o MESMO login do iFood: uma única consulta de eventos cobre todas (até 100 lojas no
 * cabeçalho) e cada evento é entregue à conta certa pelo `merchantId`. Renovar o token uma vez só evita
 * brigar pelo mesmo refresh token. */
export interface GrupoPolling {
  autorizacao_id: string;
  loja_id: string;
  contas: ContaParaPolling[];
}

const COLUNAS_POLLING = "id, loja_id, autorizacao_id, merchant_id, auto_confirmar, sincronizar_aberto, interrupcao_id, interrupcao_ate";

/** Agrupa as contas conectadas por login. `soDaConta` limita ao grupo dessa conta (polling extra após ação). */
export async function carregarGruposPolling(soDaConta?: string): Promise<GrupoPolling[]> {
  const supabase = createServiceRoleClient();
  let autorizacaoAlvo: string | null = null;
  if (soDaConta) {
    const { data } = await supabase.from("loja_integracoes").select("autorizacao_id").eq("id", soDaConta).maybeSingle();
    autorizacaoAlvo = (data?.autorizacao_id as string | null) ?? null;
    if (!autorizacaoAlvo) return [];
  }
  let consulta = supabase
    .from("loja_integracoes")
    .select(COLUNAS_POLLING)
    .eq("provedor", "ifood")
    .eq("status", "conectada")
    .not("merchant_id", "is", null)
    .not("autorizacao_id", "is", null);
  if (autorizacaoAlvo) consulta = consulta.eq("autorizacao_id", autorizacaoAlvo);
  const { data, error } = await consulta;
  if (error) throw error;

  const grupos = new Map<string, GrupoPolling>();
  for (const r of data ?? []) {
    const linha = r as unknown as ContaParaPolling & { autorizacao_id: string };
    const g = grupos.get(linha.autorizacao_id) ?? { autorizacao_id: linha.autorizacao_id, loja_id: linha.loja_id, contas: [] };
    g.contas.push({
      id: comoConexaoId(linha.id),
      loja_id: linha.loja_id,
      merchant_id: linha.merchant_id,
      auto_confirmar: linha.auto_confirmar,
      sincronizar_aberto: linha.sincronizar_aberto,
      interrupcao_id: linha.interrupcao_id,
      interrupcao_ate: linha.interrupcao_ate,
    });
    grupos.set(linha.autorizacao_id, g);
  }
  return [...grupos.values()];
}

export interface ResultadoPolling {
  recebidos: number;
  erros: number;
  geraEventos: boolean;
  /** erros por conta (id da conexão): uma conta com problema não esconde as outras */
  errosPorConta: Record<string, number>;
}

/** A conta dona de um evento: pelo `merchantId` dele; sem ele, só vale se o login tem UMA conta. */
export function contaDoEvento<C extends { merchant_id: string }>(contas: C[], evento: Pick<EventoIfood, "merchantId">): C | null {
  if (evento.merchantId) return contas.find((c) => c.merchant_id === evento.merchantId) ?? null;
  return contas.length === 1 ? contas[0] : null;
}

/** Consulta os eventos novos de um login (uma ou várias contas), grava todos, confirma (ack) logo em
 * seguida e só então aplica no banco (com nova tentativa dos que falharam antes).
 * Tudo aqui é idempotente (PK em ifood_eventos, índice único em pedidos e "do nothing" na RPC). */
export async function pollGrupo(grupo: GrupoPolling): Promise<ResultadoPolling> {
  const { autorizacao_id: autorizacaoId, loja_id: lojaId, contas } = grupo;
  const supabase = createServiceRoleClient();
  const errosPorConta: Record<string, number> = {};
  const somaErro = (id: string | null | undefined) => {
    if (id) errosPorConta[id] = (errosPorConta[id] ?? 0) + 1;
  };

  let eventos: EventoIfood[];
  try {
    eventos =
      (await ifoodFetchDaAutorizacao<EventoIfood[] | undefined>(autorizacaoId, "/events/v1.0/events:polling", {
        headers: { "x-polling-merchants": contas.map((c) => c.merchant_id).join(",") },
      })) ?? [];
  } catch (e) {
    // Se UMA loja do grupo perdeu o acesso no iFood, a consulta do grupo todo pode ser recusada (403).
    // Consulta cada conta sozinha pra só a problemática ficar de fora.
    const recusa = (e as { statusOrigem?: number })?.statusOrigem === 403;
    if (!(recusa && contas.length > 1)) throw e;
    const soma: ResultadoPolling = { recebidos: 0, erros: 0, geraEventos: false, errosPorConta: {} };
    for (const conta of contas) {
      try {
        const r = await pollGrupo({ autorizacao_id: autorizacaoId, loja_id: lojaId, contas: [conta] });
        soma.recebidos += r.recebidos;
        soma.erros += r.erros;
        soma.geraEventos ||= r.geraEventos;
        for (const [k, v] of Object.entries(r.errosPorConta)) soma.errosPorConta[k] = (soma.errosPorConta[k] ?? 0) + v;
      } catch (e2) {
        soma.erros++;
        soma.errosPorConta[conta.id] = (soma.errosPorConta[conta.id] ?? 0) + 1;
        await supabase
          .from("loja_integracoes")
          .update({ ultimo_erro: "O iFood recusou o acesso a esta loja. Reconecte esta conta.", atualizado_em: new Date().toISOString() })
          .eq("id", conta.id);
        console.error("[ifood] conta isolada falhou no polling", conta.id, e2 instanceof Error ? e2.message : e2);
      }
    }
    return soma;
  }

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
            integracao_id: contaDoEvento(contas, e)?.id ?? null,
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
        await ifoodPostDaAutorizacao(
          autorizacaoId,
          "/events/v1.0/events/acknowledgment",
          ids.slice(i, i + 2000).map((id) => ({ id })),
        );
      }
    } catch (e) {
      // nada foi confirmado: os eventos voltam no próximo polling
      erros++;
      for (const c of contas) somaErro(c.id);
      console.error("[ifood] não gravou os eventos (sem ACK)", e instanceof Error ? e.message : e);
    }
  }

  // 2) Eventos que falharam em ciclos anteriores (já confirmados, então o iFood não reenvia): tenta de
  //    novo, os mais antigos primeiro. O iFood guarda os eventos por 8 h, janela usada também aqui.
  const idsDoCiclo = new Set(eventos.map((e) => e.id));
  const idsContas = contas.map((c) => c.id);
  const { data: atrasados } = await supabase
    .from("ifood_eventos")
    .select("evento_json")
    .eq("loja_id", lojaId)
    .is("processado_em", null)
    .or(`integracao_id.in.(${idsContas.join(",")}),integracao_id.is.null`)
    .gte("recebido_em", new Date(Date.now() - 8 * 3600_000).toISOString())
    .order("recebido_em", { ascending: true })
    .limit(20);
  const fila = [
    ...((atrasados ?? []).map((r) => r.evento_json as EventoIfood | null).filter((e): e is EventoIfood => !!e && !idsDoCiclo.has(e.id))),
    ...pendentes,
  ];

  // 3) Processa, cada evento na conta dona dele.
  let geraEventos = false;
  for (const evento of fila) {
    const conta = contaDoEvento(contas, evento);
    if (!conta) {
      // Evento de uma loja que não é conta deste login (ou sem merchantId num login com várias contas):
      // fica registrado com o motivo e NÃO vira pedido em outra conta.
      await supabase
        .from("ifood_eventos")
        .update({ processado_em: new Date().toISOString(), erro: "Evento sem conta correspondente (merchantId desconhecido)." })
        .eq("id", evento.id)
        .is("processado_em", null);
      continue;
    }
    try {
      await processarEvento(conta, evento);
      // a confirmação automática do PLC gera CFM (e o iFood gera DDCR): quem chamou pode pedir um polling extra.
      if (evento.code === "PLC" && conta.auto_confirmar) geraEventos = true;
      await supabase.from("ifood_eventos").update({ processado_em: new Date().toISOString(), erro: null }).eq("id", evento.id);
    } catch (e) {
      erros++;
      somaErro(conta.id);
      const mensagem = e instanceof Error ? e.message : String(e);
      console.error("[ifood] evento falhou", evento.id, evento.code, mensagem);
      await supabase.from("ifood_eventos").update({ erro: mensagem.slice(0, 500) }).eq("id", evento.id);
    }
  }

  // 4) Por conta: aberto/fechado (falha aqui não atrapalha os pedidos) e o carimbo do último ciclo.
  for (const conta of contas) {
    let erroAberto: string | null = null;
    try {
      // precisa do módulo Merchant liberado; sem ele o polling de pedidos segue normal
      if (moduloIfoodAtivo("merchant")) await reconciliarAberto(conta);
    } catch (e) {
      console.error("[ifood] não sincronizou aberto/fechado", conta.id, e);
      erroAberto = "Não foi possível sincronizar aberto/fechado com o iFood.";
    }
    await supabase
      .from("loja_integracoes")
      .update({
        ultimo_polling_em: new Date().toISOString(),
        ultimo_erro: (errosPorConta[conta.id] ?? 0) > 0 ? "Alguns eventos do iFood falharam. Veja os logs." : erroAberto,
      })
      .eq("id", conta.id);
  }

  return { recebidos: eventos.length, erros, geraEventos, errosPorConta };
}

/** Os eventos gerados por uma ação NOSSA (confirmar, pronto, despachar, cancelar) só seriam lidos no
 * ciclo seguinte, até ~30 s depois, e a homologação mede o tempo até o ACK. Este polling extra, poucos
 * segundos depois da ação, confirma esses eventos logo. É só um polling a mais: o de 30 s não muda.
 * Recebe a CONTA da ação e consulta o login dela (todas as contas que o dividem). */
export const ATRASO_POLLING_EXTRA_MS = 3000;

export async function pollExtraDepoisDeAcao(conexao: string): Promise<void> {
  await new Promise((r) => setTimeout(r, ATRASO_POLLING_EXTRA_MS));
  try {
    const grupos = await carregarGruposPolling(conexao);
    for (const g of grupos) await pollGrupo(g);
  } catch (e) {
    // melhor esforço: o polling normal pega os eventos no próximo ciclo
    console.error("[ifood] polling extra falhou", conexao, e instanceof Error ? e.message : e);
  }
}

async function processarEvento(conta: ContaParaPolling, evento: EventoIfood) {
  const supabase = createServiceRoleClient();
  const lojaId = conta.loja_id;
  const autoConfirmar = conta.auto_confirmar;
  // Evento de entrega do Shipping (pedido do site com entregador do iFood): só vale se algum pedido nosso tem aquele id de entrega.
  if (evento.orderId && moduloIfoodAtivo("shipping")) {
    const entrega = classificarEventoEntrega(evento);
    if (entrega && (await aplicarEventoEntrega(lojaId, evento.orderId, entrega, evento.createdAt ?? null))) return;
    // entregador do iFood pedido para um pedido que nasceu no iFood (só vale se pedimos por aqui)
    const plataforma = classificarEventoPlataforma(evento);
    if (plataforma && (await aplicarEventoPlataforma(lojaId, evento.orderId, plataforma, evento.createdAt ?? null))) return;
    // eco do pedido de entrega (PLACED, CONFIRMED...): é a nossa própria entrega, nunca um pedido novo do iFood
    if (!entrega && (await entregaIfoodEhNossa(lojaId, evento.orderId))) return;
  }
  const acao = acaoDoEvento(evento.code);
  if (acao.tipo === "ignorar") return;

  // negociação de cancelamento (handshake)
  if (acao.tipo === "disputa") {
    const disputa = mapearDisputa(evento);
    if (!disputa) throw new Error("Evento de disputa em formato inesperado.");
    const { error } = await supabase.rpc("ifood_registrar_disputa", {
      p_loja_id: lojaId,
      p_integracao_id: conta.id,
      p_disputa_id: disputa.disputa_id,
      p_pedido_origem_id: disputa.pedido_origem_id,
      p_acao: disputa.acao,
      p_tipo: disputa.tipo,
      p_mensagem: disputa.mensagem,
      p_expira_em: disputa.expira_em,
      p_acao_timeout: disputa.acao_timeout,
      p_alternativas: disputa.alternativas,
      p_itens: disputa.itens,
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
      p_integracao_id: conta.id,
    });
    if (error) throw error;
    if (acao.status === "cancelado") await guardarMotivoCancelamento(conta, evento);
    if (evento.code === "DSP") {
      // o iFood confirmou a saída: o pedido passa de Prontos pra Em entrega. Melhor esforço, nunca trava o evento.
      const { error: erroSaida } = await supabase.rpc("ifood_registrar_saida", {
        p_loja_id: lojaId,
        p_origem_pedido_id: evento.orderId,
        p_quando: evento.createdAt ?? null,
        p_integracao_id: conta.id,
      });
      if (erroSaida) console.error("[ifood] não registrou a saída", evento.orderId, erroSaida.message);
    }
    return;
  }

  // PLC: busca o pedido completo, guarda o JSON cru (depuração) e registra.
  const pedidoJson = await ifoodFetch<unknown>(conta.id, `/order/v1.0/orders/${evento.orderId}`);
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
    p_integracao_id: conta.id,
  });
  if (error) throw error;

  // o iFood cancela sozinho um pedido não confirmado em poucos minutos.
  if (autoConfirmar) await confirmarPedido(conta.id, evento.orderId);
}

/** Guarda quem cancelou e por quê (metadata do evento CAN) em origem_dados, pra
 * aparecer no painel. Falha aqui não deve travar o evento: só loga. */
async function guardarMotivoCancelamento(conta: ContaParaPolling, evento: EventoIfood) {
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
      .eq("loja_id", conta.loja_id)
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
