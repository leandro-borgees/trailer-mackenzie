import type { GatewayPagamento } from "./tipos";

export interface ConfiguracaoPagamentoPublica {
  gatewayAtivo: GatewayPagamento;
  mercadoPagoPublicKey: string | null;
}

export interface ConfiguracaoPagamentoSecreta {
  pagbankToken: string | null;
  pagbankAmbiente: "sandbox" | "producao";
  mercadoPagoAccessToken: string | null;
  mercadoPagoWebhookSecret: string | null;
}

/** Dados não-secretos (qual gateway está ativo, chave pública do Mercado
 * Pago) — ficam em loja_config, de leitura pública, pra tela de pagamento
 * do cliente não depender da service_role key só pra saber qual SDK usar. */
export async function getConfiguracaoPagamentoPublica(lojaId: string): Promise<ConfiguracaoPagamentoPublica> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("loja_config")
    .select("gateway_pagamento_ativo, mercadopago_public_key")
    .eq("loja_id", lojaId)
    .maybeSingle();
  if (error) throw error;

  return {
    gatewayAtivo: (data?.gateway_pagamento_ativo as GatewayPagamento) ?? "pagbank",
    mercadoPagoPublicKey: data?.mercadopago_public_key ?? null,
  };
}

/** A loja tem o mínimo pra cobrar E confirmar um pedido? Só servidor; devolve
 * apenas sim/não. No Mercado Pago o segredo do webhook entra na conta: sem ele
 * o cliente pagaria e o pedido nunca seria confirmado. Se a leitura falhar,
 * não bloqueia a loja (a cobrança em si continua validando). */
export async function lojaRecebePagamento(lojaId: string): Promise<boolean> {
  try {
    const [publica, secreta] = await Promise.all([
      getConfiguracaoPagamentoPublica(lojaId),
      getConfiguracaoPagamentoSecreta(lojaId),
    ]);
    if (publica.gatewayAtivo === "mercado_pago") {
      return Boolean(publica.mercadoPagoPublicKey && secreta.mercadoPagoAccessToken && secreta.mercadoPagoWebhookSecret);
    }
    return Boolean(secreta.pagbankToken);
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
    .select("pagbank_token, pagbank_ambiente, mercadopago_access_token, mercadopago_webhook_secret")
    .eq("loja_id", lojaId)
    .maybeSingle();
  if (error) throw error;

  return {
    pagbankToken: data?.pagbank_token ?? null,
    pagbankAmbiente: (data?.pagbank_ambiente as "sandbox" | "producao") ?? "sandbox",
    mercadoPagoAccessToken: data?.mercadopago_access_token ?? null,
    mercadoPagoWebhookSecret: data?.mercadopago_webhook_secret ?? null,
  };
}
