import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { conexaoDoPedido, ErroConexao } from "@/lib/integracoes/conexoes";
import { motivosDeCancelamento } from "@/lib/ifood/acoes";

/** Motivos de cancelamento que o iFood aceita pra um pedido (GET /cancellationReasons), pra o
 * lojista escolher na tela. A RLS só devolve pedido de loja que ele administra. */
export async function GET(request: Request) {
  const pedidoId = new URL(request.url).searchParams.get("pedidoId");
  if (!pedidoId) return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const { data: pedido } = await supabase.from("pedidos").select("loja_id, origem, origem_pedido_id, integracao_id").eq("id", pedidoId).maybeSingle();
  if (!pedido || pedido.origem !== "ifood" || !pedido.origem_pedido_id) {
    return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
  }
  const { data: ehAdmin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: pedido.loja_id });
  if (!ehAdmin) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });

  try {
    const conta = await conexaoDoPedido(pedido);
    const motivos = await motivosDeCancelamento(conta.id, pedido.origem_pedido_id);
    return NextResponse.json({ motivos });
  } catch (e) {
    if (e instanceof ErroConexao) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[ifood] não buscou os motivos de cancelamento", e);
    return NextResponse.json({ error: "Não foi possível buscar os motivos no iFood." }, { status: 502 });
  }
}
