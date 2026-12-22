// Mesmo critério de lojaRecebePagamento, sem depender de cookies. Falha na leitura = não recebe (o bot chama alguém).
import { getConfiguracaoPagamentoSecreta } from "@/lib/pagamento/configuracao";
import { podeReceber } from "@/lib/pagamento/mp-oauth";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

export async function lojaRecebePagamentoServico(lojaId: string): Promise<boolean> {
  try {
    const [publica, secreta] = await Promise.all([
      createServiceRoleClient().from("loja_config").select("mercadopago_public_key").eq("loja_id", lojaId).maybeSingle(),
      getConfiguracaoPagamentoSecreta(lojaId),
    ]);
    return podeReceber({
      publicKey: publica.data?.mercadopago_public_key ?? null,
      accessToken: secreta.mercadoPagoAccessToken,
      webhookSecretLoja: secreta.mercadoPagoWebhookSecret,
      conexao: secreta.conexaoOAuth,
      webhookSecretApp: process.env.MERCADOPAGO_WEBHOOK_SECRET,
    });
  } catch (e) {
    console.error("[whatsapp] não li a configuração de pagamento", e);
    return false;
  }
}
