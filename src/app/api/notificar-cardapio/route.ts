import { NextResponse } from "next/server";
import webpush, { WebPushError } from "web-push";
import { createClient } from "@/lib/supabase/server";

function vapidConfigurado(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

/** Dispara a notificação "novidade no cardápio" pra quem ativou o aviso —
 * chamada pelo admin logo depois de cadastrar um produto novo. Só o próprio
 * admin logado pode chamar (checado via RLS/sessão, nada de chave de serviço). */
export async function POST(request: Request) {
  if (!vapidConfigurado()) {
    return NextResponse.json({ error: "Notificações push não configuradas." }, { status: 501 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const { nomeProduto, lojaId } = (await request.json().catch(() => ({}))) as { nomeProduto?: string; lojaId?: string };
  if (!lojaId) return NextResponse.json({ error: "Loja não informada." }, { status: 400 });

  const { data: souAdmin, error: erroAdmin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: lojaId });
  if (erroAdmin) return NextResponse.json({ error: erroAdmin.message }, { status: 500 });
  if (!souAdmin) return NextResponse.json({ error: "Acesso negado." }, { status: 403 });

  const { data: inscricoesDaLoja, error: erroInscricoes } = await supabase
    .from("push_subscriptions")
    .select("id, cliente_id, endpoint, p256dh, auth")
    .eq("loja_id", lojaId);
  if (erroInscricoes) return NextResponse.json({ error: erroInscricoes.message }, { status: 500 });
  if (!inscricoesDaLoja || inscricoesDaLoja.length === 0) return NextResponse.json({ enviadas: 0 });

  const clienteIds = [...new Set(inscricoesDaLoja.map((i) => i.cliente_id))];
  const { data: perfisComNotificacao, error: erroPerfis } = await supabase
    .from("perfis")
    .select("id")
    .eq("notificacoes_cardapio", true)
    .in("id", clienteIds);
  if (erroPerfis) return NextResponse.json({ error: erroPerfis.message }, { status: 500 });

  const habilitados = new Set((perfisComNotificacao ?? []).map((p) => p.id));
  const inscricoes = inscricoesDaLoja.filter((i) => habilitados.has(i.cliente_id));
  if (inscricoes.length === 0) return NextResponse.json({ enviadas: 0 });

  webpush.setVapidDetails(
    "mailto:contato@trailerdoerivan.com.br",
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );

  const payload = JSON.stringify({
    titulo: "Novidade no cardápio! 🎉",
    corpo: nomeProduto ? `${nomeProduto} acabou de chegar. Vem ver!` : "Tem produto novo no cardápio. Vem ver!",
    url: "/cardapio",
  });

  const resultados = await Promise.allSettled(
    inscricoes.map((s) =>
      webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload),
    ),
  );

  // endpoint expirado/inválido (404/410) — limpa do banco, não vale a pena manter.
  const expiradasIds = inscricoes
    .filter((_, i) => {
      const r = resultados[i];
      return r.status === "rejected" && r.reason instanceof WebPushError && [404, 410].includes(r.reason.statusCode);
    })
    .map((s) => s.id);
  if (expiradasIds.length > 0) {
    await supabase.from("push_subscriptions").delete().in("id", expiradasIds);
  }

  const enviadas = resultados.filter((r) => r.status === "fulfilled").length;
  return NextResponse.json({ enviadas, total: inscricoes.length });
}
