import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { createClient } from "@/lib/supabase/server";
import { PagamentosView } from "./PagamentosView";
import type { GatewayPagamento } from "@/lib/pagamento/tipos";

function mascarar(valor: string | null): string | null {
  if (!valor) return null;
  return valor.length <= 4 ? "••••" : `•••• ${valor.slice(-4)}`;
}

export default async function GestaoPagamentos({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  if (!isSupabaseConfigured) {
    return <PagamentosView lojaId={loja.id} nomeLoja={loja.nome} indisponivel />;
  }

  const supabase = await createClient();
  const [{ data: config }, { data: secreta }] = await Promise.all([
    supabase.from("loja_config").select("gateway_pagamento_ativo, mercadopago_public_key").eq("loja_id", loja.id).maybeSingle(),
    supabase
      .from("configuracoes_pagamento_secretas")
      .select("pagbank_token, pagbank_ambiente, mercadopago_access_token, mercadopago_webhook_secret")
      .eq("loja_id", loja.id)
      .maybeSingle(),
  ]);

  return (
    <PagamentosView
      lojaId={loja.id}
      nomeLoja={loja.nome}
      gatewayAtivoInicial={(config?.gateway_pagamento_ativo as GatewayPagamento) ?? "pagbank"}
      mercadoPagoPublicKeyInicial={config?.mercadopago_public_key ?? ""}
      pagbankAmbienteInicial={(secreta?.pagbank_ambiente as "sandbox" | "producao") ?? "sandbox"}
      pagbankTokenMascarado={mascarar(secreta?.pagbank_token ?? null)}
      mercadoPagoAccessTokenMascarado={mascarar(secreta?.mercadopago_access_token ?? null)}
      mercadoPagoWebhookSecretMascarado={mascarar(secreta?.mercadopago_webhook_secret ?? null)}
    />
  );
}
