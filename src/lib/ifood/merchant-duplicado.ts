import { createServiceRoleClient } from "@/lib/supabase/service-role";

/** Violação do índice único (provedor, merchant_id): a loja do iFood já está
 * ligada a outra loja do Trailler. */
export function ehMerchantDuplicado(erro: { code?: string } | null | undefined): boolean {
  return erro?.code === "23505";
}

export const MENSAGEM_MERCHANT_DUPLICADO =
  "Essa loja do iFood já está conectada a outra loja do Trailler. Desconecte-a lá antes de conectar aqui.";

/** Desfaz a conexão em andamento (tokens + status) quando o vínculo foi recusado. */
export async function abortarConexao(lojaId: string) {
  const supabase = createServiceRoleClient();
  await supabase.from("loja_integracoes_secretas").delete().eq("loja_id", lojaId).eq("provedor", "ifood");
  await supabase
    .from("loja_integracoes")
    .update({ status: "desconectada", merchant_id: null, merchant_nome: null, ultimo_erro: null, atualizado_em: new Date().toISOString() })
    .eq("loja_id", lojaId)
    .eq("provedor", "ifood");
}
