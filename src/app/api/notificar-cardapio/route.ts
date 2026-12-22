import { NextResponse } from "next/server";
import webpush, { WebPushError } from "web-push";
import { createClient } from "@/lib/supabase/server";
import { inscricoesDePromocao, removerInscricoesExpiradas } from "@/lib/push/inscricoes-loja";

function vapidConfigurado(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

/** Dispara a notificação "novidade no cardápio" pra quem ativou o aviso —
 * chamada pelo admin logo depois de cadastrar um produto novo. Só o próprio
 * admin logado pode chamar; as inscrições dos clientes são lidas com service role depois dessa checagem. */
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

  const inscricoes = await inscricoesDePromocao(lojaId);
  if (inscricoes.length === 0) return NextResponse.json({ enviadas: 0 });

  webpush.setVapidDetails(
    "mailto:contato@trailerdoerivan.com.br",
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );

  const { data: loja, error: erroLoja } = await supabase.from("lojas").select("slug").eq("id", lojaId).single();
  if (erroLoja) return NextResponse.json({ error: erroLoja.message }, { status: 500 });

  const payload = JSON.stringify({
    titulo: "Novidade no cardápio! 🎉",
    corpo: nomeProduto ? `${nomeProduto} acabou de chegar. Vem ver!` : "Tem produto novo no cardápio. Vem ver!",
    url: `/l/${loja.slug}/cardapio`,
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
  await removerInscricoesExpiradas(lojaId, expiradasIds);

  const enviadas = resultados.filter((r) => r.status === "fulfilled").length;
  return NextResponse.json({ enviadas, total: inscricoes.length });
}
