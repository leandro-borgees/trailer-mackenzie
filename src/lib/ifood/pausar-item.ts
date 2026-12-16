import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { ifoodPatch } from "@/lib/ifood/client";
import { moduloIfoodAtivo } from "@/lib/ifood/modulos";

/** Pausa/reativa no iFood o item vinculado a um produto, ANTES de gravar aqui. Quem chama já
 * conferiu que o usuário administra `lojaId` e que o produto é dessa loja. Lança se o iFood
 * recusar; devolve false quando não há o que sincronizar. */
export async function sincronizarDisponibilidadeIfood(
  lojaId: string,
  ifoodItemId: string | null,
  disponivel: boolean,
): Promise<boolean> {
  // sem o módulo Catálogo liberado não dá pra pausar no iFood: a mudança segue só aqui
  if (!moduloIfoodAtivo("catalog") || !ifoodItemId) return false;

  const { data: integracao } = await createServiceRoleClient()
    .from("loja_integracoes")
    .select("merchant_id, status")
    .eq("loja_id", lojaId)
    .eq("provedor", "ifood")
    .maybeSingle();
  if (integracao?.status !== "conectada" || !integracao.merchant_id) return false;

  await ifoodPatch(lojaId, `/catalog/v2.0/merchants/${integracao.merchant_id}/items/status`, {
    itemId: ifoodItemId,
    status: disponivel ? "AVAILABLE" : "UNAVAILABLE",
  });
  return true;
}
