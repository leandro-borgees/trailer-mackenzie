import { modoDemo, vazia } from "@/lib/mock/demo/modo";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

export type StatusIntegracao = "desconectada" | "aguardando_autorizacao" | "conectada" | "erro";

export interface IntegracaoLoja {
  /** fonte de importação do cardápio (no máximo uma por loja; só iFood) */
  fonte_catalogo?: boolean;
  /** identidade estável da conta (loja_integracoes.id) */
  id: string;
  /** nome curto escolhido pelo lojista (aparece em Pedidos quando o canal tem 2+ contas) */
  nome_curto: string | null;
  /** 99Food: identificador do vínculo da conta no portal da 99Food */
  app_shop_id: string | null;
  provedor: "ifood" | "99food";
  auto_confirmar: boolean;
  status: StatusIntegracao;
  merchant_id: string | null;
  merchant_nome: string | null;
  ultimo_polling_em: string | null;
  ultimo_erro: string | null;
  sincronizar_aberto: boolean;
}

/** Estado das integrações da loja (sem tokens — esses ficam em outra tabela,
 * só acessível pelo servidor). A RLS deixa só o admin da loja ler. */
export async function getIntegracoesDaLoja(lojaId: string): Promise<IntegracaoLoja[]> {
  if (modoDemo) return vazia(lojaId) ? [] : (await import("@/lib/mock/demo/gestao")).demoIntegracoes();
  if (!isSupabaseConfigured) return [];

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("loja_integracoes")
    .select("id, nome_curto, app_shop_id, provedor, auto_confirmar, status, merchant_id, merchant_nome, ultimo_polling_em, ultimo_erro, sincronizar_aberto, fonte_catalogo")
    .eq("loja_id", lojaId)
    .order("criado_em", { ascending: true });
  if (error) throw error;
  return (data ?? []) as IntegracaoLoja[];
}

import type { ContaParaNome } from "@/lib/integracoes/nomes";

/** Contas da loja no formato das regras de nome/filtro de Pedidos. `ativa` = conectada (conta desfeita só
 * aparece no histórico). */
export function contasParaNome(integracoes: IntegracaoLoja[]): ContaParaNome[] {
  return integracoes.map((i) => ({
    id: i.id,
    provedor: i.provedor,
    nome_curto: i.nome_curto,
    merchant_nome: i.merchant_nome,
    ativa: i.status !== "desconectada",
  }));
}
