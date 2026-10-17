import { timingSafeEqual } from "node:crypto";
import { after, NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { registrarFalha } from "@/lib/saude/registrar";
import { pollExtraDepoisDeAcao, pollLoja, type IntegracaoParaPolling } from "@/lib/ifood/eventos";

function segredoConfere(recebido: string | null): boolean {
  const esperado = process.env.CRON_SECRET;
  if (!esperado || !recebido) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(`Bearer ${esperado}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Chamada de tempos em tempos pelo pg_cron do Supabase (a cada 30 s): faz o
 * polling de eventos de todas as lojas com o iFood conectado. Protegida por
 * CRON_SECRET — nunca aberta ao público. */
async function executar(request: Request) {
  if (!segredoConfere(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("loja_integracoes")
    .select("loja_id, merchant_id, auto_confirmar, sincronizar_aberto, interrupcao_id, interrupcao_ate")
    .eq("provedor", "ifood")
    .eq("status", "conectada")
    .not("merchant_id", "is", null);
  if (error) return NextResponse.json({ error: "Falha ao listar integrações." }, { status: 500 });

  const lojas = (data ?? []) as IntegracaoParaPolling[];
  const resultados = await Promise.allSettled(lojas.map((l) => pollLoja(l)));

  // confirmou pedido sozinho neste ciclo: confirma (ACK) o CFM/DDCR logo, sem segurar a resposta do cron.
  const comEventosNovos = lojas.filter((_, i) => {
    const r = resultados[i];
    return r.status === "fulfilled" && r.value.geraEventos;
  });
  if (comEventosNovos.length > 0) {
    after(() => Promise.allSettled(comEventosNovos.map((l) => pollExtraDepoisDeAcao(l.loja_id))));
  }

  await Promise.all(
    resultados.map(async (r, i) => {
      if (r.status === "rejected") {
        const mensagem = r.reason instanceof Error ? r.reason.message : String(r.reason);
        console.error("[ifood] polling falhou para a loja", lojas[i].loja_id, mensagem);
        await registrarFalha({ tipo: "ifood_polling", lojaId: lojas[i].loja_id, mensagem });
      } else if (r.value.erros > 0) {
        await registrarFalha({
          tipo: "ifood_polling",
          lojaId: lojas[i].loja_id,
          mensagem: `${r.value.erros} de ${r.value.recebidos} evento(s) do iFood falharam ao processar.`,
        });
      }
    }),
  );

  return NextResponse.json({
    lojas: lojas.length,
    falhas: resultados.filter((r) => r.status === "rejected").length,
  });
}

export const GET = executar;
export const POST = executar;
