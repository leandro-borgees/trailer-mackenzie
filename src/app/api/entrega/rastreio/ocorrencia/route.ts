import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { lerTokenRastreio } from "@/lib/entrega/rastreio-token";
import { OCORRENCIAS } from "@/lib/entrega/ocorrencias";
import { modoDemo } from "@/lib/mock/demo/modo";

/** Registra um problema na entrega pra loja ver. Não muda o status do pedido. */
export async function POST(request: Request) {
  const { token, motivo } = (await request.json().catch(() => ({}))) as { token?: unknown; motivo?: unknown };
  if (typeof motivo !== "string" || !(motivo in OCORRENCIAS)) return NextResponse.json({ error: "Motivo inválido." }, { status: 400 });
  if (modoDemo && token === "demo") return NextResponse.json({ ok: true });
  const pedidoId = modoDemo ? null : lerTokenRastreio(token);
  if (!pedidoId) return NextResponse.json({ error: "Link inválido ou vencido." }, { status: 410 });

  const { data, error } = await createServiceRoleClient().rpc("registrar_ocorrencia_entrega", { p_pedido: pedidoId, p_motivo: motivo });
  if (error) return NextResponse.json({ error: "Não foi possível registrar. Ligue para a loja." }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Entrega encerrada." }, { status: 410 });
  return NextResponse.json({ ok: true });
}
