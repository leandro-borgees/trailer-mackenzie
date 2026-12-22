import { podeReceber, RENOVAR_SOB_DEMANDA_MS } from "./mp-oauth";

export interface ConfiguracaoPagamentoPublica {
  mercadoPagoPublicKey: string | null;
}

export interface ConfiguracaoPagamentoSecreta {
  mercadoPagoAccessToken: string | null;
  mercadoPagoWebhookSecret: string | null;
  /** Preenchido quando a loja conectou a conta pelo botão (OAuth): o access token acima é o dessa conta. */
  conexaoOAuth: { publicKey: string; userId: string } | null;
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
 * apenas sim/não. O segredo do webhook entra na conta (o da loja, ou o do app
 * quando conectada por OAuth): sem ele o cliente pagaria e o pedido nunca seria
 * confirmado. Se a leitura falhar, não bloqueia a loja (a cobrança em si
 * continua validando). */
export async function lojaRecebePagamento(lojaId: string): Promise<boolean> {
  try {
    const [publica, secreta] = await Promise.all([
      getConfiguracaoPagamentoPublica(lojaId),
      getConfiguracaoPagamentoSecreta(lojaId),
    ]);
    return podeReceber({
      publicKey: publica.mercadoPagoPublicKey,
      accessToken: secreta.mercadoPagoAccessToken,
      webhookSecretLoja: secreta.mercadoPagoWebhookSecret,
      conexao: secreta.conexaoOAuth,
      webhookSecretApp: process.env.MERCADOPAGO_WEBHOOK_SECRET,
    });
  } catch (e) {
    console.error("lojaRecebePagamento: não consegui ler a configuração", e);
    return true;
  }
}

/** Tokens/segredos de verdade — só acessível via service_role (usado em
 * rotas de servidor que precisam chamar o gateway, sem sessão de admin).
 * Loja conectada por OAuth usa o token da conexão (nunca cai no colado, nem
 * se vencer). O segredo de webhook da loja continua sendo devolvido: um Pix
 * criado antes de conectar ainda é avisado no webhook antigo. */
export async function getConfiguracaoPagamentoSecreta(lojaId: string): Promise<ConfiguracaoPagamentoSecreta> {
  const { createServiceRoleClient } = await import("@/lib/supabase/service-role");
  const { conexaoComToken } = await import("./mp-conexao");
  const supabase = createServiceRoleClient();
  const [{ data, error }, oauth] = await Promise.all([
    supabase
      .from("configuracoes_pagamento_secretas")
      .select("mercadopago_access_token, mercadopago_webhook_secret")
      .eq("loja_id", lojaId)
      .maybeSingle(),
    conexaoComToken(lojaId, RENOVAR_SOB_DEMANDA_MS),
  ]);
  if (error) throw error;

  return {
    mercadoPagoAccessToken: oauth ? oauth.accessToken : (data?.mercadopago_access_token ?? null),
    mercadoPagoWebhookSecret: data?.mercadopago_webhook_secret ?? null,
    conexaoOAuth: oauth ? { publicKey: oauth.conexao.public_key, userId: oauth.conexao.mp_user_id } : null,
  };
}
