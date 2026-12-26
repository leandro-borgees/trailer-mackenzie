import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

/** Prévia do cupom com código. O desconto de verdade é calculado no banco, ao criar o pedido. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Entre na sua conta para usar um cupom." }, { status: 401 });

  if (user.is_anonymous) return NextResponse.json({ error: "Cupom com código é para quem tem conta." }, { status: 401 });

  const corpo = (await request.json().catch(() => null)) as { lojaId?: string; codigo?: string } | null;
  const codigo = String(corpo?.codigo ?? "").trim();
  if (!corpo?.lojaId || !codigo || codigo.length > 20) return NextResponse.json({ error: "Informe o código do cupom." }, { status: 400 });

  const { data, error } = await createServiceRoleClient().rpc("cupom_codigo_consultar", { p_loja_id: corpo.lojaId, p_codigo: codigo, p_cliente_id: user.id });
  if (error || !data) return NextResponse.json({ error: "Cupom indisponível agora." }, { status: 503 });
  if (data.erro) return NextResponse.json({ error: data.erro }, { status: 404 });
  return NextResponse.json({
    cupom: { id: data.id, codigo: data.codigo, percentual: data.tipo === "percentual", valor: Number(data.valor), minimo: Number(data.minimo), expira_em: data.expira_em },
  });
}
