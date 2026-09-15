import { requireAdmin } from "@/lib/data/perfil";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { createClient } from "@/lib/supabase/server";
import { PagamentosView } from "./PagamentosView";
import type { GatewayPagamento } from "@/lib/pagamento/tipos";

function mascarar(valor: string | null): string | null {
  if (!valor) return null;
  return valor.length <= 4 ? "••••" : `•••• ${valor.slice(-4)}`;
}

export default async function GestaoPagamentos() {
  await requireAdmin();

  if (!isSupabaseConfigured) {
    return <PagamentosView indisponivel />;
  }

  const supabase = await createClient();
  const [{ data: loja }, { data: secreta }] = await Promise.all([
    supabase.from("loja_config").select("gateway_pagamento_ativo, mercadopago_public_key").eq("id", 1).maybeSingle(),
    supabase
      .from("configuracoes_pagamento_secretas")
      .select("pagbank_token, pagbank_ambiente, mercadopago_access_token, mercadopago_webhook_secret")
      .eq("id", 1)
      .maybeSingle(),
  ]);

  return (
    <PagamentosView
      gatewayAtivoInicial={(loja?.gateway_pagamento_ativo as GatewayPagamento) ?? "pagbank"}
      mercadoPagoPublicKeyInicial={loja?.mercadopago_public_key ?? ""}
      pagbankAmbienteInicial={(secreta?.pagbank_ambiente as "sandbox" | "producao") ?? "sandbox"}
      pagbankTokenMascarado={mascarar(secreta?.pagbank_token ?? null)}
      mercadoPagoAccessTokenMascarado={mascarar(secreta?.mercadopago_access_token ?? null)}
      mercadoPagoWebhookSecretMascarado={mascarar(secreta?.mercadopago_webhook_secret ?? null)}
    />
  );
}
