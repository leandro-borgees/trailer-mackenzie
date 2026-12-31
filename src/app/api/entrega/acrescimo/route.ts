import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { salvarAcrescimoEntrega } from "@/lib/entrega/salvar-config";

// Só o acréscimo de tempo de entrega (tela enxuta do operador) — ver salvar-config.ts.
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const corpo = (await request.json().catch(() => ({}))) as { lojaId?: string; minutos?: number };
  if (!corpo.lojaId) return NextResponse.json({ error: "Loja não informada." }, { status: 400 });

  const { data: souAdmin, error: erroAdmin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: corpo.lojaId });
  if (erroAdmin) return NextResponse.json({ error: erroAdmin.message }, { status: 500 });
  if (!souAdmin) return NextResponse.json({ error: "Acesso negado." }, { status: 403 });

  const r = await salvarAcrescimoEntrega(supabase, corpo.lojaId, Number(corpo.minutos ?? 0));
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true });
}
