import { createServiceRoleClient } from "@/lib/supabase/service-role";

/** Violação do índice único (provedor, merchant_id): a loja do iFood já está
 * ligada a outra loja do Trailler (ou a outra conta desta mesma loja). */
export function ehMerchantDuplicado(erro: { code?: string } | null | undefined): boolean {
  return erro?.code === "23505";
}

export const MENSAGEM_MERCHANT_DUPLICADO =
  "Essa loja do iFood já está conectada (nesta ou em outra loja do Trailler). Desconecte-a lá antes de conectar aqui.";

/** Desfaz uma conexão em andamento quando o vínculo foi recusado: apaga a SESSÃO do fluxo e, se a conta ainda
 * não tinha loja do iFood, a linha criada pra ela. NUNCA apaga a autorização nem as outras contas da loja. */
export async function abortarConexao(sessaoId: string, conexaoId?: string | null) {
  const supabase = createServiceRoleClient();
  await supabase.from("integracao_sessoes").delete().eq("id", sessaoId);
  if (conexaoId) {
    await supabase
      .from("loja_integracoes")
      .delete()
      .eq("id", conexaoId)
      .is("merchant_id", null)
      .in("status", ["aguardando_autorizacao", "desconectada"]);
  }
}
