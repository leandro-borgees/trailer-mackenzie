// Dados da página de cartão sem login: tudo sai do pedido assinado no link. Só servidor.
import { getConfiguracaoPagamentoSecreta } from "@/lib/pagamento/configuracao";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { lojaLiberada, whatsappAtivo } from "./config";
import { lerTokenPagamento } from "./link";

export async function pedidoDoLink(token: unknown) {
  if (!whatsappAtivo()) return null;
  const pedidoId = lerTokenPagamento(token);
  if (!pedidoId) return null;
  const db = createServiceRoleClient();
  const { data: p } = await db
    .from("pedidos")
    .select("id, loja_id, canal, status, estoque_pendente_em, valor_total, lojas!inner(slug, nome)")
    .eq("id", pedidoId)
    .maybeSingle();
  const loja = p?.lojas as unknown as { slug: string; nome: string } | undefined;
  if (!p || !loja || p.canal !== "whatsapp" || !lojaLiberada(loja.slug)) return null;
  const situacao = p.status === "cancelado" ? "cancelado" : p.status !== "aguardando_pagamento" || p.estoque_pendente_em ? "pago" : "aberto";
  return { pedidoId: p.id as string, lojaId: p.loja_id as string, loja: loja.nome, total: Number(p.valor_total), situacao } as const;
}

/** Chave pública da conta que vai receber (a da conexão OAuth, ou a colada pela loja). */
export async function chavePublica(lojaId: string): Promise<string | null> {
  const { data } = await createServiceRoleClient().from("loja_config").select("mercadopago_public_key").eq("loja_id", lojaId).maybeSingle();
  return data?.mercadopago_public_key ?? (await getConfiguracaoPagamentoSecreta(lojaId)).conexaoOAuth?.publicKey ?? null;
}
