import { NextResponse } from "next/server";
import { modoDemo } from "@/lib/mock/demo/modo";
import { createClient } from "@/lib/supabase/server";
import { criarTokenCliente, criarTokenRastreio } from "@/lib/entrega/rastreio-token";

/** Link que o lojista manda pro entregador. Só admin da loja do pedido recebe. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const pedidoId = url.searchParams.get("pedidoId");
  if (!pedidoId) return NextResponse.json({ error: "Pedido não informado." }, { status: 400 });

  if (modoDemo) return NextResponse.json({ caminho: "/entregar/demo", cliente: "/acompanhar/demo" });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const { data: pedido } = await supabase
    .from("pedidos")
    .select("id, loja_id, tipo_entrega")
    .eq("id", pedidoId)
    .maybeSingle();
  if (!pedido || pedido.tipo_entrega !== "entrega") return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });

  const { data: souAdmin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: pedido.loja_id });
  if (!souAdmin) return NextResponse.json({ error: "Acesso negado." }, { status: 403 });

  return NextResponse.json({ caminho: `/entregar/${criarTokenRastreio(pedido.id)}`, cliente: `/acompanhar/${criarTokenCliente(pedido.id)}` });
}
