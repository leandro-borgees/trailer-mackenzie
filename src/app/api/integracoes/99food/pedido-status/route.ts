import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { cancelarPedido99, confirmarPedido99, pedidoEntregue99, pedidoPronto99, pedidoRetirado99 } from "@/lib/99food/acoes";
import { Erro99 } from "@/lib/99food/client";
import { conexaoDoPedido, ErroConexao } from "@/lib/integracoes/conexoes";
import { motivosPara } from "@/lib/99food/motivos";

const STATUS_VALIDOS = ["em_preparo", "finalizado", "retirado", "cancelado"];
const erro = (mensagem: string, status: number) => NextResponse.json({ error: mensagem }, { status });

/** Muda o status de um pedido da 99Food pelo painel: avisa a 99Food primeiro e só grava aqui se ela aceitar. */
export async function POST(request: Request) {
  const { pedidoId, novoStatus, motivoCancelamento } = await request.json().catch(() => ({}));
  if (typeof pedidoId !== "string" || !STATUS_VALIDOS.includes(novoStatus)) return erro("Requisição inválida.", 400);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return erro("Não autenticado.", 401);

  const { data: pedido } = await supabase
    .from("pedidos")
    .select("loja_id, origem, origem_pedido_id, integracao_id, status, origem_dados")
    .eq("id", pedidoId)
    .maybeSingle();
  if (!pedido || pedido.origem !== "99food" || !pedido.origem_pedido_id) return erro("Pedido não encontrado.", 404);
  const { data: ehAdmin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: pedido.loja_id });
  if (!ehAdmin) return erro("Sem permissão.", 403);

  // A conta que recebe a ação é a gravada NO PEDIDO (nunca "a integração da loja").
  let conta;
  try {
    conta = await conexaoDoPedido(pedido);
  } catch (e) {
    if (e instanceof ErroConexao) return erro(e.message, e.status);
    throw e;
  }
  if (conta.status !== "conectada") return erro("A conta da 99Food deste pedido está desconectada. Reconecte em Integrações.", 409);

  const { loja_id: lojaId, origem_pedido_id: orderId, status: atual } = pedido;
  const contaId = conta.id;
  const retirada = pedido.origem_dados?.tipo === "retirada";
  const entregaDaLoja = !retirada && pedido.origem_dados?.entregue_por === "MERCHANT";

  // A 99Food não aceita pular etapa: confirmar > pronto > entregue/retirado. Cancelar só depois de confirmar.
  let chamada: () => Promise<unknown>;
  let motivoEnviado: string | null = null;
  if (novoStatus === "em_preparo") {
    if (atual !== "recebido") return erro("Este pedido já foi aceito.", 409);
    chamada = () => confirmarPedido99(contaId, orderId);
  } else if (novoStatus === "finalizado") {
    if (atual !== "em_preparo") return erro("Aceite o pedido antes de marcar como pronto.", 409);
    chamada = () => pedidoPronto99(contaId, orderId);
  } else if (novoStatus === "retirado") {
    if (atual !== "finalizado") return erro("Marque o pedido como pronto primeiro.", 409);
    if (retirada) chamada = () => pedidoRetirado99(contaId, orderId);
    else if (entregaDaLoja) chamada = () => pedidoEntregue99(contaId, orderId);
    else return erro("A entrega deste pedido é da 99Food. Ele conclui sozinho.", 409);
  } else {
    if (atual === "recebido") return erro("Aceite o pedido antes de cancelar.", 409);
    if (atual !== "em_preparo" && atual !== "finalizado") return erro("Este pedido já foi encerrado.", 409);
    const motivo = motivosPara(entregaDaLoja).find((m) => m.codigo === motivoCancelamento);
    if (!motivo) return erro("Escolha o motivo do cancelamento.", 400);
    motivoEnviado = motivo.descricao;
    chamada = () => cancelarPedido99(contaId, orderId, motivo.codigo, motivo.descricao);
  }

  try {
    await chamada();
  } catch (e) {
    console.error("[99food] ação no pedido falhou", e instanceof Erro99 ? e.message : e);
    return erro("A 99Food não aceitou a mudança. O pedido continua como estava.", 502);
  }

  if (motivoEnviado) {
    // grava quem cancelou e por quê, pra aparecer no detalhe do pedido.
    const { error: erroMotivo } = await createServiceRoleClient().rpc("food99_atualizar_status", {
      p_loja_id: lojaId,
      p_origem_pedido_id: orderId,
      p_status: "cancelado",
      p_cancelamento: { origem: "RESTAURANT", motivo: motivoEnviado },
      p_integracao_id: contaId,
    });
    if (!erroMotivo) return NextResponse.json({ ok: true });
  }

  const { error } = await supabase.rpc("atualizar_status_pedido", { p_id: pedidoId, p_novo_status: novoStatus });
  if (error) return erro("A 99Food aceitou, mas não consegui atualizar o pedido aqui. Atualize a página.", 500);
  return NextResponse.json({ ok: true });
}
