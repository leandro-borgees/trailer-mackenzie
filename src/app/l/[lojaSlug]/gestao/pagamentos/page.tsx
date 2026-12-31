import { modoDemo, vazia } from "@/lib/mock/demo/modo";
import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { bloquearFinanceiro } from "@/lib/data/perfil";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { createClient } from "@/lib/supabase/server";
import { comissaoDaLoja } from "@/lib/pagamento/comissao";
import { conexaoDisponivel, lerConexao } from "@/lib/pagamento/mp-conexao";
import { PagamentosView } from "./PagamentosView";

function mascarar(valor: string | null): string | null {
  if (!valor) return null;
  return valor.length <= 4 ? "••••" : `•••• ${valor.slice(-4)}`;
}

export default async function GestaoPagamentos({
  params,
  searchParams,
}: {
  params: Promise<{ lojaSlug: string }>;
  searchParams: Promise<{ mp?: string }>;
}) {
  const { lojaSlug } = await params;
  const { mp } = await searchParams;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  await bloquearFinanceiro(lojaSlug, loja.id);

  if (modoDemo) {
    return vazia(loja.id) ? (
      <PagamentosView lojaId={loja.id} nomeLoja={loja.nome} podeConectar />
    ) : (
      <PagamentosView lojaId={loja.id} nomeLoja={loja.nome} podeConectar contaConectada={{ nome: "Conta Demonstração", id: "000000", validade: "2027-06-01T00:00:00Z" }} mercadoPagoPublicKeyInicial="TEST-demonstracao" />
    );
  }

  if (!isSupabaseConfigured) {
    return <PagamentosView lojaId={loja.id} nomeLoja={loja.nome} indisponivel />;
  }

  const supabase = await createClient();
  const [{ data: config }, { data: secreta }] = await Promise.all([
    supabase.from("loja_config").select("mercadopago_public_key").eq("loja_id", loja.id).maybeSingle(),
    supabase
      .from("configuracoes_pagamento_secretas")
      .select("mercadopago_access_token, mercadopago_webhook_secret")
      .eq("loja_id", loja.id)
      .maybeSingle(),
  ]);

  // a conexão é lida com service role: confere o admin antes, e só nome/id da conta vão pro navegador
  const { data: souAdmin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: loja.id });
  const [conexao, podeConectar] =
    souAdmin === true ? await Promise.all([lerConexao(loja.id), conexaoDisponivel()]) : [null, false];

  const comissaoCentavos = conexao ? await comissaoDaLoja({ userId: conexao.mp_user_id }) : 0;

  return (
    <PagamentosView
      comissaoCentavos={comissaoCentavos}
      // recria o formulário quando conecta/desconecta, pra não ficar com a public key velha no campo
      key={conexao?.mp_user_id ?? "manual"}
      lojaId={loja.id}
      nomeLoja={loja.nome}
      contaConectada={conexao ? { nome: conexao.conta_nome, id: conexao.mp_user_id, validade: conexao.expira_em } : null}
      podeConectar={podeConectar}
      retornoConexao={mp}
      mercadoPagoPublicKeyInicial={config?.mercadopago_public_key ?? ""}
      mercadoPagoAccessTokenMascarado={mascarar(secreta?.mercadopago_access_token ?? null)}
      mercadoPagoWebhookSecretMascarado={mascarar(secreta?.mercadopago_webhook_secret ?? null)}
    />
  );
}
