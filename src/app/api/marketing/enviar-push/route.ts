import { NextResponse } from "next/server";
import webpush, { WebPushError } from "web-push";
import { createClient } from "@/lib/supabase/server";
import { getClientesAdmin } from "@/lib/data/clientes-admin";
import { aplicarVariaveis, pertenceAoPublico } from "@/lib/marketing/campanha";
import type { PublicoCampanha } from "@/lib/data/campanhas-admin";

/** Dispara uma campanha por push. O público é recalculado AQUI (nada de lista vinda do client)
 * e quem já recebeu essa campanha por push é pulado. Só admin da loja da campanha. */
export async function POST(request: Request) {
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
    return NextResponse.json({ error: "Notificações push não configuradas." }, { status: 501 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const { campanhaId } = (await request.json().catch(() => ({}))) as { campanhaId?: string };
  if (!campanhaId) return NextResponse.json({ error: "Campanha não informada." }, { status: 400 });

  // RLS: só enxerga a campanha quem é admin da loja dela.
  const { data: campanha } = await supabase
    .from("campanhas")
    .select("id, loja_id, nome, publico_alvo, mensagem, status")
    .eq("id", campanhaId)
    .maybeSingle();
  if (!campanha) return NextResponse.json({ error: "Campanha não encontrada." }, { status: 404 });
  if (!campanha.mensagem?.trim()) return NextResponse.json({ error: "A campanha está sem mensagem." }, { status: 400 });
  if (campanha.status === "cancelada" || campanha.status === "concluida") {
    return NextResponse.json({ error: "Campanha cancelada ou concluída não pode ser enviada." }, { status: 400 });
  }

  const lojaId = campanha.loja_id as string;
  const { data: souAdmin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: lojaId });
  if (!souAdmin) return NextResponse.json({ error: "Acesso negado." }, { status: 403 });

  const { data: loja } = await supabase.from("lojas").select("slug, nome").eq("id", lojaId).maybeSingle();
  if (!loja) return NextResponse.json({ error: "Loja não encontrada." }, { status: 404 });

  const clientes = await getClientesAdmin(lojaId);
  const publico = clientes
    .filter((c) => pertenceAoPublico({ ...c, id: c.cliente_id }, campanha.publico_alvo as PublicoCampanha))
    .map((c) => ({ id: c.cliente_id, nome: c.nome }));
  if (publico.length === 0) return NextResponse.json({ enviadas: 0, motivo: "publico_vazio" });

  const { data: jaEnviados } = await supabase.from("campanha_envios").select("cliente_id").eq("campanha_id", campanhaId).eq("canal", "push");
  const pulados = new Set((jaEnviados ?? []).map((e) => e.cliente_id));
  const alvo = new Map(publico.filter((p) => !pulados.has(p.id)).map((p) => [p.id, p.nome]));
  if (alvo.size === 0) return NextResponse.json({ enviadas: 0, motivo: "todos_ja_receberam" });

  const { data: inscricoes } = await supabase
    .from("push_subscriptions")
    .select("id, cliente_id, endpoint, p256dh, auth")
    .eq("loja_id", lojaId)
    .in("cliente_id", [...alvo.keys()]);
  const { data: consentidos } = await supabase
    .from("perfis")
    .select("id")
    .eq("notificacoes_cardapio", true)
    .in("id", [...new Set((inscricoes ?? []).map((i) => i.cliente_id))]);
  const habilitados = new Set((consentidos ?? []).map((p) => p.id));
  const envios = (inscricoes ?? []).filter((i) => habilitados.has(i.cliente_id));
  if (envios.length === 0) return NextResponse.json({ enviadas: 0, motivo: "sem_inscritos" });

  webpush.setVapidDetails("mailto:contato@trailerdoerivan.com.br", process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);

  const resultados = await Promise.allSettled(
    envios.map((s) =>
      webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({
          titulo: loja.nome,
          corpo: aplicarVariaveis(campanha.mensagem as string, alvo.get(s.cliente_id) ?? ""),
          url: `/l/${loja.slug}/cardapio`,
        }),
      ),
    ),
  );

  const expiradas = envios
    .filter((_, i) => {
      const r = resultados[i];
      return r.status === "rejected" && r.reason instanceof WebPushError && [404, 410].includes(r.reason.statusCode);
    })
    .map((s) => s.id);
  if (expiradas.length > 0) await supabase.from("push_subscriptions").delete().in("id", expiradas);

  // um cliente com 2 aparelhos conta uma vez
  const recebeu = [...new Set(envios.filter((_, i) => resultados[i].status === "fulfilled").map((s) => s.cliente_id))];
  if (recebeu.length > 0) {
    await supabase
      .from("campanha_envios")
      .upsert(
        recebeu.map((cliente_id) => ({ loja_id: lojaId, campanha_id: campanhaId, cliente_id, canal: "push" })),
        { onConflict: "campanha_id,cliente_id,canal", ignoreDuplicates: true },
      );
  }

  return NextResponse.json({ enviadas: recebeu.length, falhas: envios.length - resultados.filter((r) => r.status === "fulfilled").length });
}
