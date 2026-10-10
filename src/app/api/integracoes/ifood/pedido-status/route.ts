import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { cancelarPedido, despacharSeEntregaPropria, pedidoPronto, PedidoAgendadoAindaNaoLiberado } from "@/lib/ifood/acoes";

const STATUS_VALIDOS = ["em_preparo", "finalizado", "retirado", "cancelado"];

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
    .select("loja_id, origem, origem_pedido_id")
    .eq("id", pedidoId)
    .maybeSingle();
  if (!pedido || pedido.origem !== "ifood" || !pedido.origem_pedido_id) {
    return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
  }
  const { data: ehAdmin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: pedido.loja_id });
  if (!ehAdmin) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });

  try {
    // "retirado" só chama o iFood na entrega própria (dispatch, depois do "Pronto"); o resto ele
    // conclui sozinho. "em_preparo" já foi confirmado na chegada.
    if (novoStatus === "finalizado") await pedidoPronto(pedido.loja_id, pedido.origem_pedido_id);
    if (novoStatus === "retirado") await despacharSeEntregaPropria(pedido.loja_id, pedido.origem_pedido_id);
    if (novoStatus === "cancelado") await cancelarPedido(pedido.loja_id, pedido.origem_pedido_id, motivoCancelamento);
  } catch (e) {
    if (e instanceof PedidoAgendadoAindaNaoLiberado) {
      return NextResponse.json({ error: e.message }, { status: 409 });
    }
    console.error("[ifood] ação no pedido falhou", e);
    return NextResponse.json({ error: "O iFood não aceitou a mudança. O pedido continua como estava." }, { status: 502 });
  }

  const { error } = await supabase.rpc("atualizar_status_pedido", { p_id: pedidoId, p_novo_status: novoStatus });
  if (error) return NextResponse.json({ error: "Não foi possível atualizar o pedido." }, { status: 500 });

  return NextResponse.json({ ok: true });
}
