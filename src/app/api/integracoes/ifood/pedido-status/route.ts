import { after, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { conexaoDoPedido, ErroConexao } from "@/lib/integracoes/conexoes";
import { pollExtraDepoisDeAcao } from "@/lib/ifood/eventos";
import { cancelarPedido, despacharSeEntregaPropria, pedidoPronto, PedidoAgendadoAindaNaoLiberado } from "@/lib/ifood/acoes";

// "a_caminho" e "entregue" = etapas da ENTREGA da própria loja (dispatch no iFood); não são status do pedido.
const STATUS_VALIDOS = ["em_preparo", "finalizado", "retirado", "cancelado", "a_caminho", "entregue"];

/** Muda o status de um pedido do iFood pelo painel: avisa o iFood PRIMEIRO e,
 * só se der certo, grava aqui (a própria RPC do admin confere a permissão). */
export async function POST(request: Request) {
  const { pedidoId, novoStatus, motivoCancelamento } = await request.json().catch(() => ({}));
  if (
    typeof pedidoId !== "string" ||
    !STATUS_VALIDOS.includes(novoStatus) ||
    (motivoCancelamento !== undefined && typeof motivoCancelamento !== "string")
  ) {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  // lido com a sessão do usuário: a RLS só devolve pedido de loja que ele administra.
  const { data: pedido } = await supabase
    .from("pedidos")
    .select("loja_id, origem, origem_pedido_id, integracao_id, status, entrega_status, origem_dados")
    .eq("id", pedidoId)
    .maybeSingle();
  if (!pedido || pedido.origem !== "ifood" || !pedido.origem_pedido_id) {
    return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
  }
  const { data: ehAdmin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: pedido.loja_id });
  if (!ehAdmin) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });

  // A conta que recebe a ação é a gravada NO PEDIDO (nunca "a integração da loja").
  let conta;
  try {
    conta = await conexaoDoPedido(pedido);
  } catch (e) {
    if (e instanceof ErroConexao) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
  if (conta.status !== "conectada") {
    return NextResponse.json({ error: "A conta do iFood deste pedido está desconectada. Reconecte em Integrações." }, { status: 409 });
  }

  // Entrega da própria loja: Pronto → "Saiu para entrega" (dispatch) → "Entregue".
  if (novoStatus === "a_caminho" || novoStatus === "entregue") {
    const entregaDaLoja = pedido.origem_dados?.tipo === "entrega" && pedido.origem_dados?.entregue_por === "MERCHANT";
    if (!entregaDaLoja) return NextResponse.json({ error: "Este pedido não é de entrega da loja." }, { status: 400 });
    if (novoStatus === "a_caminho" && pedido.status !== "finalizado") {
      return NextResponse.json({ error: "Marque o pedido como pronto antes de sair para entrega." }, { status: 409 });
    }
    try {
      // só o início da saída avisa o iFood; "entregue" é fechamento local (o iFood conclui por conta própria).
      if (novoStatus === "a_caminho") {
        const despachou = await despacharSeEntregaPropria(conta.id, pedido.origem_pedido_id);
        if (!despachou) throw new Error("iFood não confirmou que o pedido é entrega da loja");
      }
    } catch (e) {
      if (e instanceof PedidoAgendadoAindaNaoLiberado) return NextResponse.json({ error: e.message }, { status: 409 });
      console.error("[ifood] dispatch falhou", e);
      return NextResponse.json({ error: "O iFood não aceitou o despacho. O pedido continua como estava." }, { status: 502 });
    }
    const { error } = await supabase.rpc("atualizar_entrega_pedido", { p_id: pedidoId, p_entrega_status: novoStatus });
    if (error) return NextResponse.json({ error: error.message ?? "Não foi possível atualizar a entrega." }, { status: 409 });
    if (novoStatus === "a_caminho") after(() => pollExtraDepoisDeAcao(conta.id));
    return NextResponse.json({ ok: true });
  }

  try {
    // "retirado" só chama o iFood na entrega própria (dispatch, depois do "Pronto"); o resto ele
    // conclui sozinho. "em_preparo" já foi confirmado na chegada.
    if (novoStatus === "finalizado") await pedidoPronto(conta.id, pedido.origem_pedido_id);
    if (novoStatus === "retirado" && pedido.entrega_status !== "a_caminho") {
      await despacharSeEntregaPropria(conta.id, pedido.origem_pedido_id);
    }
    if (novoStatus === "cancelado") await cancelarPedido(conta.id, pedido.origem_pedido_id, motivoCancelamento);
  } catch (e) {
    if (e instanceof PedidoAgendadoAindaNaoLiberado) {
      return NextResponse.json({ error: e.message }, { status: 409 });
    }
    console.error("[ifood] ação no pedido falhou", e);
    return NextResponse.json({ error: "O iFood não aceitou a mudança. O pedido continua como estava." }, { status: 502 });
  }

  const { error } = await supabase.rpc("atualizar_status_pedido", { p_id: pedidoId, p_novo_status: novoStatus });
  if (error) return NextResponse.json({ error: "Não foi possível atualizar o pedido." }, { status: 500 });

  // pronto / despacho / cancelamento geram eventos no iFood: confirma (ACK) em poucos segundos.
  if (novoStatus === "finalizado" || novoStatus === "cancelado" || novoStatus === "retirado") {
    after(() => pollExtraDepoisDeAcao(conta.id));
  }
  return NextResponse.json({ ok: true });
}
