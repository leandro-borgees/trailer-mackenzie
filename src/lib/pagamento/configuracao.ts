export interface ConfiguracaoPagamentoPublica {
  mercadoPagoPublicKey: string | null;
}

export interface ConfiguracaoPagamentoSecreta {
  mercadoPagoAccessToken: string | null;
  mercadoPagoWebhookSecret: string | null;
}

/** Dados não-secretos (chave pública do Mercado Pago) — ficam em loja_config, de leitura pública, pra tela de pagamento
 * do cliente não depender da service_role key só pra saber qual SDK usar. */
export async function getConfiguracaoPagamentoPublica(lojaId: string): Promise<ConfiguracaoPagamentoPublica> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("loja_config")
    .select("mercadopago_public_key")
    .eq("loja_id", lojaId)
    .maybeSingle();
  if (error) throw error;

  return {
    mercadoPagoPublicKey: data?.mercadopago_public_key ?? null,
  };
}

/** A loja tem o mínimo pra cobrar E confirmar um pedido? Só servidor; devolve
 * apenas sim/não. O segredo do webhook entra na conta: sem ele
 * o cliente pagaria e o pedido nunca seria confirmado. Se a leitura falhar,
 * não bloqueia a loja (a cobrança em si continua validando). */
export async function lojaRecebePagamento(lojaId: string): Promise<boolean> {
  try {
    const [publica, secreta] = await Promise.all([
      getConfiguracaoPagamentoPublica(lojaId),
      getConfiguracaoPagamentoSecreta(lojaId),
    ]);
    return Boolean(publica.mercadoPagoPublicKey && secreta.mercadoPagoAccessToken && secreta.mercadoPagoWebhookSecret);
  } catch (e) {
    console.error("lojaRecebePagamento: não consegui ler a configuração", e);
    return true;
  }
}

/** Tokens/segredos de verdade — só acessível via service_role (usado em
 * rotas de servidor que precisam chamar o gateway, sem sessão de admin). */
export async function getConfiguracaoPagamentoSecreta(lojaId: string): Promise<ConfiguracaoPagamentoSecreta> {
  const { createServiceRoleClient } = await import("@/lib/supabase/service-role");
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("configuracoes_pagamento_secretas")
    .select("mercadopago_access_token, mercadopago_webhook_secret")
    .eq("loja_id", lojaId)
    .maybeSingle();
  if (error) throw error;

  return {
    mercadoPagoAccessToken: data?.mercadopago_access_token ?? null,
    mercadoPagoWebhookSecret: data?.mercadopago_webhook_secret ?? null,
  };
}
