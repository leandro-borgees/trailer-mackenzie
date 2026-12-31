import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { salvarConfigEntrega, type EntradaConfigEntrega } from "@/lib/entrega/salvar-config";

// Salva as regras de entrega da loja. Só o admin da loja (is_admin_da_loja); a validação e a
// geocodificação ficam em salvar-config.ts (compartilhado com o Assistente).
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const c = (await request.json().catch(() => ({}))) as EntradaConfigEntrega & { lojaId?: string };
  if (!c.lojaId) return NextResponse.json({ error: "Loja não informada." }, { status: 400 });

  const { data: souAdmin, error: erroAdmin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: c.lojaId });
  if (erroAdmin) return NextResponse.json({ error: erroAdmin.message }, { status: 500 });
  if (!souAdmin) return NextResponse.json({ error: "Acesso negado." }, { status: 403 });

  const r = await salvarConfigEntrega(supabase, c.lojaId, c);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, aviso: r.aviso, zonas: r.zonas, zonasAnterior: r.zonasAnterior, cenarios: r.cenarios });
}
