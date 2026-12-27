import { createServiceRoleClient } from "@/lib/supabase/service-role";

export type TipoFalha = "cobranca" | "webhook_pagamento" | "ifood_polling" | "99food_webhook" | "ifood_shipping" | "push_pedido";

const ROTULOS: Record<TipoFalha, string> = {
  cobranca: "Falha ao criar cobrança",
  webhook_pagamento: "Falha no webhook de pagamento",
  ifood_polling: "Falha no polling do iFood",
  "99food_webhook": "Falha no webhook da 99Food",
  ifood_shipping: "Falha na entrega do iFood (Shipping)",
  push_pedido: "Falha no aviso de pedido novo",
};

// Mesmo tipo + loja dentro dessa janela: grava, mas não avisa de novo (o polling roda a cada 30 s).
const JANELA_ALERTA_MS = 15 * 60 * 1000;

interface Falha {
  tipo: TipoFalha;
  lojaId?: string | null;
  mensagem: string;
  detalhe?: Record<string, unknown>;
}

/** Guarda a falha em `eventos_saude` e, se `ALERTA_WEBHOOK_URL` estiver definida, avisa o dono.
 * Melhor esforço: NUNCA lança nem atrasa o fluxo que chamou (use sem await ou com await, tanto faz). */
export async function registrarFalha(falha: Falha): Promise<void> {
  try {
    const supabase = createServiceRoleClient();
    const lojaId = falha.lojaId ?? null;

    let jaAvisado = false;
    let consulta = supabase
      .from("eventos_saude")
      .select("id", { head: true, count: "exact" })
      .eq("tipo", falha.tipo)
      .gte("criado_em", new Date(Date.now() - JANELA_ALERTA_MS).toISOString());
    consulta = lojaId ? consulta.eq("loja_id", lojaId) : consulta.is("loja_id", null);
    const { count } = await consulta;
    jaAvisado = (count ?? 0) > 0;

    await supabase.from("eventos_saude").insert({
      loja_id: lojaId,
      tipo: falha.tipo,
      mensagem: falha.mensagem.slice(0, 500),
      detalhe: falha.detalhe ?? null,
    });

    if (!jaAvisado) await avisarDono(falha);
  } catch (e) {
    console.error("[saude] não consegui registrar a falha", falha.tipo, e);
  }
}

/** POST de texto simples pra qualquer serviço de aviso (ntfy.sh, Slack, Discord…). Sem a env, não faz nada. */
async function avisarDono(falha: Falha) {
  const url = process.env.ALERTA_WEBHOOK_URL;
  if (!url) return;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain; charset=utf-8", Title: `Trailler: ${ROTULOS[falha.tipo]}` },
      body: `${ROTULOS[falha.tipo]}${falha.lojaId ? ` (loja ${falha.lojaId})` : ""}\n${falha.mensagem}`.slice(0, 900),
      signal: AbortSignal.timeout(5000),
    });
  } catch (e) {
    console.error("[saude] não consegui enviar o aviso", e);
  }
}
