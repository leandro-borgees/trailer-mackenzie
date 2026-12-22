import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";

/** Volta a loja ao que era: a public key anterior (se o token colado ainda é o mesmo) ou nenhuma. */
export async function POST(request: Request) {
  const { lojaId } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;

  const { error } = await createServiceRoleClient().rpc("mercadopago_desconectar", { p_loja_id: lojaId });
  if (error) {
    console.error("[mercadopago] desconectar", error.message);
    return NextResponse.json({ error: "Não foi possível desconectar." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
