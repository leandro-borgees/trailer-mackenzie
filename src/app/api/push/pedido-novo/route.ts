import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import webpush, { WebPushError } from "web-push";
import { aparelhosParaEnviar, montarAviso, type MotivoAviso } from "@/lib/push/aviso-pedido";
import { registrarFalha } from "@/lib/saude/registrar";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

function segredoConfere(recebido: string | null): boolean {
  const esperado = process.env.CRON_SECRET;
  if (!esperado || !recebido) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(`Bearer ${esperado}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Chamada pelo banco (gatilho `pedidos_avisar_novo`): avisa os aparelhos do painel da loja. */
export async function POST(request: Request) {
  if (!segredoConfere(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  const nada = (motivo: string) => NextResponse.json({ enviadas: 0, motivo });
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return nada("push_nao_configurado");

  const corpo = (await request.json().catch(() => ({}))) as { pedido_id?: string; motivo?: MotivoAviso };
  if (!corpo.pedido_id || (corpo.motivo !== "novo" && corpo.motivo !== "sem_estoque")) {
    return NextResponse.json({ error: "Pedido não informado." }, { status: 400 });
  }

  const banco = createServiceRoleClient();
  const { data: pedido, error } = await banco
    .from("pedidos")
    .select("id, loja_id, numero, origem, origem_codigo, canal, valor_total, status, estoque_pendente_em, origem_dados")
    .eq("id", corpo.pedido_id)
    .maybeSingle();
  if (error) {
    await registrarFalha({ tipo: "push_pedido", mensagem: `ler o pedido: ${error.message}` });
    return NextResponse.json({ error: "Falha ao ler o pedido." }, { status: 500 });
  }
  if (!pedido) return nada("sem_pedido");
  const valeAinda = corpo.motivo === "novo" ? ["recebido", "em_preparo"].includes(pedido.status) : Boolean(pedido.estoque_pendente_em);
  if (!valeAinda) return nada("ja_mudou");

  const [inscritos, daLoja, vinculados, superAdmins] = await Promise.all([
    banco.from("push_inscricoes_painel").select("id, user_id, endpoint, p256dh, auth").eq("loja_id", pedido.loja_id),
    banco.from("lojas").select("slug").eq("id", pedido.loja_id).maybeSingle(),
    banco.from("loja_admins").select("perfil_id").eq("loja_id", pedido.loja_id),
    banco.from("perfis").select("id").eq("is_super_admin", true),
  ]);
  // sem isto, banco falhando viraria "sem aparelho" e ninguém ficaria sabendo
  const falha = inscritos.error ?? daLoja.error ?? vinculados.error ?? superAdmins.error;
  if (falha) {
    await registrarFalha({ tipo: "push_pedido", lojaId: pedido.loja_id, mensagem: `ler os aparelhos: ${falha.message}` });
    return NextResponse.json({ error: "Falha ao ler os aparelhos." }, { status: 500 });
  }
  const inscricoes = inscritos.data;
  const loja = daLoja.data;
  const vinculos = vinculados.data;
  const supers = superAdmins.data;
  // mesma regra de is_admin_da_loja: admin da loja ou super admin
  const admins = [...(vinculos ?? []).map((v) => v.perfil_id as string), ...(supers ?? []).map((s) => s.id as string)];
  const aparelhos = aparelhosParaEnviar(inscricoes ?? [], admins);
  if (!loja || aparelhos.length === 0) return nada("sem_aparelho");

  webpush.setVapidDetails("mailto:contato@teifood.com.br", process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  const mensagem = JSON.stringify(montarAviso(pedido, loja.slug, corpo.motivo));
  const resultados = await Promise.allSettled(
    aparelhos.map((a) =>
      // pedido novo entregue horas depois só confunde: urgente e com validade curta
      webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, mensagem, { urgency: "high", TTL: 600 }),
    ),
  );

  const expirados: string[] = [];
  const recusas: string[] = [];
  resultados.forEach((r, i) => {
    if (r.status !== "rejected") return;
    if (r.reason instanceof WebPushError && [404, 410].includes(r.reason.statusCode)) expirados.push(aparelhos[i].endpoint);
    else recusas.push(r.reason instanceof WebPushError ? `HTTP ${r.reason.statusCode}` : String(r.reason));
  });
  // o mesmo aparelho pode ter linha de mais de uma conta: apaga pelo endereço
  if (expirados.length > 0) await banco.from("push_inscricoes_painel").delete().in("endpoint", expirados);
  if (recusas.length > 0) await registrarFalha({ tipo: "push_pedido", lojaId: pedido.loja_id, mensagem: recusas.join(", ") });

  return NextResponse.json({ enviadas: resultados.filter((r) => r.status === "fulfilled").length });
}
