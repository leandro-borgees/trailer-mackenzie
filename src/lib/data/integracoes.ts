import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

export type StatusIntegracao = "desconectada" | "aguardando_autorizacao" | "conectada" | "erro";

export interface IntegracaoLoja {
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
  if (!isSupabaseConfigured) return [];

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("loja_integracoes")
    .select("provedor, auto_confirmar, status, merchant_id, merchant_nome, ultimo_polling_em, ultimo_erro, sincronizar_aberto")
    .eq("loja_id", lojaId);
  if (error) throw error;
  return (data ?? []) as IntegracaoLoja[];
}
