import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import webpush from "web-push";
import { aplicarVariaveis } from "@/lib/marketing/campanha";
import { inscricoesDePromocao, removerInscricoesExpiradas } from "@/lib/push/inscricoes-loja";
import { dentroDoHorario, escolher } from "@/lib/recuperacao/escolher";
import { registrarFalha } from "@/lib/saude/registrar";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

function segredoConfere(recebido: string | null): boolean {
  const esperado = process.env.CRON_SECRET;
  if (!esperado || !recebido) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(`Bearer ${esperado}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Chamada de hora em hora pelo banco: avisa por notificação quem parou de pedir. */
export async function POST(request: Request) {
  if (!segredoConfere(request.headers.get("authorization"))) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return NextResponse.json({ enviadas: 0 });
  webpush.setVapidDetails("mailto:contato@teifood.com.br", process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);

  const db = createServiceRoleClient();
  const { data: regras, error } = await db.from("recuperacao_regras").select("loja_id, dias, cupom_valor, minimo_produtos, mensagem").eq("ativa", true);
  if (error) return NextResponse.json({ error: "Falha ao ler as regras." }, { status: 500 });

  const agora = new Date();
  let enviadas = 0;
  for (const regra of regras ?? []) {
    const lojaId = regra.loja_id as string;
    try {
      const [{ data: loja }, { data: config }] = await Promise.all([
        db.from("lojas").select("slug, nome, ativa").eq("id", lojaId).maybeSingle(),
        db.from("loja_config").select("endereco_uf").eq("loja_id", lojaId).maybeSingle(),
      ]);
      if (!loja?.ativa || !dentroDoHorario(agora, config?.endereco_uf ?? null)) continue;

      const inscricoes = await inscricoesDePromocao(lojaId);
      if (inscricoes.length === 0) continue;
      const inscritos = new Set(inscricoes.map((i) => i.cliente_id));
      const [clientes, envios] = await Promise.all([
        db.from("clientes_loja").select("cliente_id, ultimo_pedido_em").eq("loja_id", lojaId).in("cliente_id", [...inscritos]),
        db.from("recuperacao_envios").select("cliente_id, ultimo_pedido_em").eq("loja_id", lojaId).in("cliente_id", [...inscritos]),
      ]);
      if (clientes.error || envios.error) throw clientes.error ?? envios.error;

      for (const alvo of escolher(clientes.data, inscritos, envios.data, agora, regra.dias).slice(0, 50)) {
        // reserva antes de enviar: duas execuções não mandam duas vezes
        const reserva = await db.from("recuperacao_envios").insert({ loja_id: lojaId, ...alvo });
        if (reserva.error) continue;
        const valor = Number(regra.cupom_valor);
        if (valor > 0) {
          const cupom = await db.from("cupons").insert({ loja_id: lojaId, cliente_id: alvo.cliente_id, valor, minimo_produtos: regra.minimo_produtos, expira_em: new Date(agora.getTime() + 7 * 86_400_000).toISOString(), origem: "recuperacao" });
          if (cupom.error) throw cupom.error;
        }
        const { data: perfil } = await db.from("perfis").select("nome").eq("id", alvo.cliente_id).maybeSingle();
        const corpo = JSON.stringify({ titulo: loja.nome, corpo: aplicarVariaveis(regra.mensagem, perfil?.nome ?? ""), url: `/l/${loja.slug}/cardapio` });
        const aparelhos = inscricoes.filter((i) => i.cliente_id === alvo.cliente_id);
        const resultados = await Promise.allSettled(aparelhos.map((s) => webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, corpo)));
        await removerInscricoesExpiradas(lojaId, aparelhos.filter((_, i) => {
          const r = resultados[i];
          return r.status === "rejected" && [404, 410].includes((r.reason as { statusCode?: number }).statusCode ?? 0);
        }).map((s) => s.id));
        if (resultados.some((r) => r.status === "fulfilled")) enviadas++;
      }
    } catch (e) {
      await registrarFalha({ tipo: "push_pedido", lojaId, mensagem: `recuperação de cliente: ${e instanceof Error ? e.message : String((e as { message?: string }).message ?? e)}` });
    }
  }
  return NextResponse.json({ enviadas });
}
