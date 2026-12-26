import { NextResponse } from "next/server";
import { emailDoPagador } from "@/lib/auth/convidado";
import { retomarPedido } from "@/lib/pagamento/retomar";
import { createClient } from "@/lib/supabase/server";

/** Cliente logado: pagar de novo (Pix) ou cancelar o próprio pedido que ainda não foi pago. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const corpo = (await request.json().catch(() => null)) as { pedidoId?: string; acao?: string } | null;
  if (!corpo?.pedidoId || !/^[0-9a-f-]{36}$/i.test(corpo.pedidoId) || (corpo.acao !== "pix" && corpo.acao !== "cancelar")) {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }
  try {
    const r = await retomarPedido({ pedidoId: corpo.pedidoId, acao: corpo.acao, userId: user.id, email: emailDoPagador(user) });
    if (r.estado === "recusado") return NextResponse.json({ error: r.erro, refazer: r.refazer ?? false }, { status: r.status });
    return NextResponse.json(r);
  } catch (e) {
    console.error("pagamento/pedido:", e);
    return NextResponse.json({ error: "Não deu certo agora. Tente de novo." }, { status: 500 });
  }
}
