import { NextResponse } from "next/server";
import { modoDemo } from "@/lib/mock/demo/modo";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { lerTokenRastreio } from "@/lib/entrega/rastreio-token";

/** Recebe o GPS do celular do entregador. Sem login: a autorização é o token assinado do link. */
export async function POST(request: Request) {
  const { token, lat, lng } = (await request.json().catch(() => ({}))) as { token?: unknown; lat?: unknown; lng?: unknown };

  if (modoDemo) return token === "demo" ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Link inválido ou vencido." }, { status: 410 });

  const pedidoId = lerTokenRastreio(token);
  if (!pedidoId) return NextResponse.json({ error: "Link inválido ou vencido." }, { status: 410 });
  if (typeof lat !== "number" || typeof lng !== "number" || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) {
    return NextResponse.json({ error: "Localização inválida." }, { status: 400 });
  }

  const { data: gravou, error } = await createServiceRoleClient().rpc("registrar_posicao_entrega", {
    p_pedido: pedidoId,
    p_lat: lat,
    p_lng: lng,
  });
  if (error) return NextResponse.json({ error: "Não foi possível salvar a localização." }, { status: 500 });
  if (!gravou) return NextResponse.json({ error: "Entrega encerrada." }, { status: 410 });
  return NextResponse.json({ ok: true });
}
