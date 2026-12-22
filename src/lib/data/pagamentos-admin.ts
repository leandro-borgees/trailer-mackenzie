"use client";

export interface AtualizarConfiguracaoPagamentoInput {
  mercadoPagoPublicKey: string;
  // campos em branco = mantém o valor já salvo (nunca reexibimos o token
  // inteiro na tela, só os últimos 4 dígitos).
  mercadoPagoAccessToken?: string;
  mercadoPagoWebhookSecret?: string;
}

export async function atualizarConfiguracaoPagamentoSupabase(
  lojaId: string,
  input: AtualizarConfiguracaoPagamentoInput,
): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { error: erroLoja } = await supabase
    .from("loja_config")
    .update({ mercadopago_public_key: input.mercadoPagoPublicKey.trim() || null })
    .eq("loja_id", lojaId);
  if (erroLoja) throw erroLoja;

  const atualizacaoSecreta: Record<string, string> = {};
  if (input.mercadoPagoAccessToken?.trim()) atualizacaoSecreta.mercadopago_access_token = input.mercadoPagoAccessToken.trim();
  if (input.mercadoPagoWebhookSecret?.trim()) atualizacaoSecreta.mercadopago_webhook_secret = input.mercadoPagoWebhookSecret.trim();

  // nenhum segredo novo digitado: os salvos ficam como estão
  if (Object.keys(atualizacaoSecreta).length === 0) return;

  const { error: erroSecreta } = await supabase
    .from("configuracoes_pagamento_secretas")
    .update(atualizacaoSecreta)
    .eq("loja_id", lojaId);
  if (erroSecreta) throw erroSecreta;
}
