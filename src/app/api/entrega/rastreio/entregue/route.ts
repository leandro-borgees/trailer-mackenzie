import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { lerTokenRastreio } from "@/lib/entrega/rastreio-token";
import { modoDemo } from "@/lib/mock/demo/modo";

/** O entregador confirma a entrega pelo link. A regra inteira está na RPC (só service_role). */
export async function POST(request: Request) {
  const { token } = (await request.json().catch(() => ({}))) as { token?: unknown };
  if (modoDemo && token === "demo") return NextResponse.json({ ok: true });
  const pedidoId = modoDemo ? null : lerTokenRastreio(token);
  if (!pedidoId) return NextResponse.json({ error: "Link inválido ou vencido." }, { status: 410 });

  const { data, error } = await createServiceRoleClient().rpc("entregar_pedido_por_link", { p_pedido: pedidoId });
  if (error) return NextResponse.json({ error: "Não foi possível confirmar. Avise a loja." }, { status: 500 });
  if (data !== "ok" && data !== "ja_entregue") return NextResponse.json({ error: "Este pedido não pode ser concluído por aqui. Avise a loja." }, { status: 409 });
  return NextResponse.json({ ok: true });
}
