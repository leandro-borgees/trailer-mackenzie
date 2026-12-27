import { modoDemo } from "@/lib/mock/demo/modo";
import { createClient } from "@/lib/supabase/server";
import { resumirOperacoes } from "@/lib/ifood/shipping-log";

export interface EventoSaude {
  id: string;
  loja_id: string | null;
  tipo: "cobranca" | "webhook_pagamento" | "ifood_polling" | "99food_webhook" | "ifood_shipping" | "push_pedido";
  mensagem: string;
  criado_em: string;
  loja_nome: string | null;
}

export interface PollingLoja {
  /** uma linha por CONTA do iFood (a loja pode ter várias) */
  conta_id: string;
  conta_nome: string | null;
  loja_id: string;
  loja_nome: string;
  status: string;
  ultimo_polling_em: string | null;
  ultimo_erro: string | null;
  parado: boolean;
}

/** Visão de saúde do sistema (só leitura, RLS: super-admin). */
export async function getSaude(): Promise<{ eventos: EventoSaude[]; polling: PollingLoja[] }> {
  if (modoDemo) return (await import("@/lib/mock/demo/gestao")).demoSaude();
  const supabase = await createClient();
  const [{ data: eventos, error: e1 }, { data: integ, error: e2 }, { data: lojas, error: e3 }] = await Promise.all([
    supabase.from("eventos_saude").select("id, loja_id, tipo, mensagem, criado_em").order("criado_em", { ascending: false }).limit(50),
    supabase.from("loja_integracoes").select("id, nome_curto, merchant_nome, loja_id, status, ultimo_polling_em, ultimo_erro").eq("provedor", "ifood").eq("status", "conectada"),
    supabase.from("lojas").select("id, nome"),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  if (e3) throw e3;

  const nomes = new Map((lojas ?? []).map((l) => [l.id as string, l.nome as string]));
  return {
    eventos: (eventos ?? []).map((e) => ({ ...(e as Omit<EventoSaude, "loja_nome">), loja_nome: e.loja_id ? (nomes.get(e.loja_id) ?? null) : null })),
    polling: (integ ?? []).map((i) => ({
      conta_id: i.id as string,
      conta_nome: ((i.nome_curto as string | null) || (i.merchant_nome as string | null)) ?? null,
      loja_id: i.loja_id,
      loja_nome: nomes.get(i.loja_id) ?? i.loja_id,
      status: i.status,
      ultimo_polling_em: i.ultimo_polling_em,
      ultimo_erro: i.ultimo_erro,
      // o cron roda a cada 30 s: sem sinal há mais de 3 min = parado
      parado: !i.ultimo_polling_em || Date.now() - new Date(i.ultimo_polling_em).getTime() > 3 * 60 * 1000,
    })),
  };
}

/** Métricas do Shipping do iFood nas últimas 24 h (critério de homologação: taxa de sucesso e latência). RLS: super-admin. */
export async function getMetricasShipping() {
  if (modoDemo) return (await import("@/lib/mock/demo/gestao")).demoMetricasShipping;
  const supabase = await createClient();
  const desde = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data, error } = await supabase.from("ifood_shipping_operacoes").select("operacao, ok, duracao_ms").gte("criado_em", desde).limit(5000);
  if (error) return null;
  return resumirOperacoes((data ?? []) as { operacao: string; ok: boolean; duracao_ms: number }[]);
}
