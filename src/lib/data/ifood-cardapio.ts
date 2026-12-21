// O que o Cardápio precisa saber do iFood (só servidor): se o envio está disponível e quais produtos já estão lá.
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { moduloIfoodAtivo } from "@/lib/ifood/modulos";

export interface InfoIfoodCardapio {
  /** módulo Catalog ligado E ao menos uma conta do iFood conectada: só então os botões aparecem */
  disponivel: boolean;
  /** produtos que já têm item no iFood */
  vinculados: string[];
}

export async function getInfoIfoodCardapio(lojaId: string): Promise<InfoIfoodCardapio> {
  if (!moduloIfoodAtivo("catalog")) return { disponivel: false, vinculados: [] };
  const supabase = createServiceRoleClient();
  const { data: contas } = await supabase.from("loja_integracoes").select("id").eq("loja_id", lojaId).eq("provedor", "ifood").eq("status", "conectada").not("merchant_id", "is", null);
  if (!contas || contas.length === 0) return { disponivel: false, vinculados: [] };
  const { data } = await supabase.from("produto_vinculos_externos").select("produto_id").eq("loja_id", lojaId).eq("tipo", "item").in("integracao_id", contas.map((c) => c.id as string));
  return { disponivel: true, vinculados: [...new Set((data ?? []).map((v) => v.produto_id as string))] };
}
