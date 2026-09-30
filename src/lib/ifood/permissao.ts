import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Confirma no servidor que o usuário logado é admin da loja. Devolve uma
 * resposta de erro pronta se não for (nunca confiar em loja_id do client). */
export async function exigirAdminDaLoja(lojaId: unknown): Promise<NextResponse | null> {
  if (typeof lojaId !== "string" || !lojaId) return NextResponse.json({ error: "Loja não informada." }, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const { data: ehAdmin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: lojaId });
  if (!ehAdmin) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  return null;
}
