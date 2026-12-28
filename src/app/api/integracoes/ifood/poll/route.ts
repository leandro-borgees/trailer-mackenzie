import { timingSafeEqual } from "node:crypto";
import { after, NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { registrarFalha } from "@/lib/saude/registrar";
import { carregarGruposPolling, pollExtraDepoisDeAcao, pollGrupo } from "@/lib/ifood/eventos";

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

  let grupos;
  try {
    grupos = await carregarGruposPolling();
  } catch {
    return NextResponse.json({ error: "Falha ao listar integrações." }, { status: 500 });
  }
  const resultados = await Promise.allSettled(grupos.map((g) => pollGrupo(g)));

  // confirmou pedido sozinho neste ciclo: confirma (ACK) o CFM/DDCR logo, sem segurar a resposta do cron.
  const comEventosNovos = grupos.filter((_, i) => {
    const r = resultados[i];
    return r.status === "fulfilled" && r.value.geraEventos;
  });
  if (comEventosNovos.length > 0) {
    after(() => Promise.allSettled(comEventosNovos.map((g) => pollExtraDepoisDeAcao(g.contas[0].id))));
  }

  await Promise.all(
    resultados.map(async (r, i) => {
      const grupo = grupos[i];
      if (r.status === "rejected") {
        const mensagem = r.reason instanceof Error ? r.reason.message : String(r.reason);
        console.error("[ifood] polling falhou para o login", grupo.autorizacao_id, mensagem);
        // a falha é do login inteiro: marca cada conta dele e registra uma vez por loja
        await createServiceRoleClient()
          .from("loja_integracoes")
          .update({ ultimo_erro: "Falha ao consultar o iFood. Veja o painel de saúde.", atualizado_em: new Date().toISOString() })
          .in("id", grupo.contas.map((c) => c.id))
          // conta que já caiu em erro guarda o aviso de reconectar, que é o que resolve
          .eq("status", "conectada");
        await registrarFalha({ tipo: "ifood_polling", lojaId: grupo.loja_id, mensagem });
      } else if (r.value.erros > 0) {
        await registrarFalha({
          tipo: "ifood_polling",
          lojaId: grupo.loja_id,
          mensagem: `${r.value.erros} de ${r.value.recebidos} evento(s) do iFood falharam ao processar.`,
        });
      }
    }),
  );

  return NextResponse.json({
    logins: grupos.length,
    contas: grupos.reduce((n, g) => n + g.contas.length, 0),
    falhas: resultados.filter((r) => r.status === "rejected").length,
  });
}

export const GET = executar;
export const POST = executar;
