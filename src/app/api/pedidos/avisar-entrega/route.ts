import { NextResponse } from "next/server";
import webpush, { WebPushError } from "web-push";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

/** Avisa por push o cliente do site que o pedido saiu para entrega. Melhor esforço: o painel
 * chama DEPOIS de gravar `a_caminho`; o estado do pedido é conferido aqui (nada vem do client). */
export async function POST(request: Request) {
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
    return NextResponse.json({ enviadas: 0, motivo: "push_nao_configurado" });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const { pedidoId } = (await request.json().catch(() => ({}))) as { pedidoId?: string };
  if (!pedidoId) return NextResponse.json({ error: "Pedido não informado." }, { status: 400 });

  // RLS: só enxerga o pedido quem é admin da loja dele
  const { data: pedido } = await supabase
    .from("pedidos")
    .select("id, loja_id, cliente_id, entrega_status")
    .eq("id", pedidoId)
    .maybeSingle();
  if (!pedido) return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });

  const { data: souAdmin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: pedido.loja_id });
  if (!souAdmin) return NextResponse.json({ error: "Acesso negado." }, { status: 403 });

  if (pedido.entrega_status !== "a_caminho") return NextResponse.json({ enviadas: 0, motivo: "nao_saiu" });
  if (!pedido.cliente_id) return NextResponse.json({ enviadas: 0, motivo: "sem_cliente" });

  // Daqui pra baixo com service role: o admin da loja não lê (RLS) o perfil nem as inscrições do
  // cliente. A permissão de quem chama já foi conferida acima, e tudo é filtrado pelo pedido.
  const servico = createServiceRoleClient();
  const [{ data: loja }, { data: perfil }, { data: todas }] = await Promise.all([
    servico.from("lojas").select("slug, nome").eq("id", pedido.loja_id).maybeSingle(),
    servico.from("perfis").select("notificacoes_cardapio").eq("id", pedido.cliente_id).maybeSingle(),
    servico
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth, avisos_pedido")
      .eq("loja_id", pedido.loja_id)
      .eq("cliente_id", pedido.cliente_id),
  ]);
  const inscricoes = (todas ?? []).filter((s) => s.avisos_pedido || perfil?.notificacoes_cardapio);
  if (!loja || inscricoes.length === 0) return NextResponse.json({ enviadas: 0, motivo: "sem_inscritos" });

  webpush.setVapidDetails("mailto:contato@trailerdoerivan.com.br", process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);

  const resultados = await Promise.allSettled(
    inscricoes.map((s) =>
      webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({
          titulo: loja.nome,
          corpo: "Seu pedido saiu para entrega! Toque para acompanhar.",
          url: `/l/${loja.slug}/pedido/${pedido.id}`,
        }),
      ),
    ),
  );

  const expiradas = inscricoes
    .filter((_, i) => {
      const r = resultados[i];
      return r.status === "rejected" && r.reason instanceof WebPushError && [404, 410].includes(r.reason.statusCode);
    })
    .map((s) => s.id);
  if (expiradas.length > 0) await servico.from("push_subscriptions").delete().in("id", expiradas);

  return NextResponse.json({ enviadas: resultados.filter((r) => r.status === "fulfilled").length });
}
