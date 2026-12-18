import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { ifoodPatch } from "@/lib/ifood/client";
import { moduloIfoodAtivo } from "@/lib/ifood/modulos";
import { comoConexaoId, type ConexaoId } from "@/lib/integracoes/conexoes";

interface AlvoPausa {
  conexao: ConexaoId;
  merchantId: string;
  itemId: string;
}

/** Em quais contas do iFood o produto existe: os vínculos por conta (`produto_vinculos_externos`) e, pra loja
 * com UMA conta só, o campo antigo `produtos.ifood_item_id`. Com 2+ contas, produto sem vínculo por conta
 * fica de fora (não adivinha). Só entram contas conectadas. */
async function alvosDoProduto(lojaId: string, produtoId: string): Promise<AlvoPausa[]> {
  const supabase = createServiceRoleClient();
  const { data: vinculos } = await supabase
    .from("produto_vinculos_externos")
    .select("integracao_id, item_externo_id")
    .eq("loja_id", lojaId)
    .eq("produto_id", produtoId);
  const { data: contas } = await supabase
    .from("loja_integracoes")
    .select("id, merchant_id, status")
    .eq("loja_id", lojaId)
    .eq("provedor", "ifood");
  const porId = new Map((contas ?? []).map((c) => [c.id as string, c]));

  const alvos: AlvoPausa[] = [];
  for (const v of vinculos ?? []) {
    const c = porId.get(v.integracao_id as string);
    if (c?.status === "conectada" && c.merchant_id) {
      alvos.push({ conexao: comoConexaoId(c.id as string), merchantId: c.merchant_id as string, itemId: v.item_externo_id as string });
    }
  }
  if (alvos.length === 0 && (contas ?? []).length === 1) {
    const unica = contas![0];
    const { data: produto } = await supabase.from("produtos").select("ifood_item_id").eq("id", produtoId).eq("loja_id", lojaId).maybeSingle();
    if (unica.status === "conectada" && unica.merchant_id && produto?.ifood_item_id) {
      alvos.push({ conexao: comoConexaoId(unica.id as string), merchantId: unica.merchant_id as string, itemId: produto.ifood_item_id as string });
    }
  }
  return alvos;
}

/** Pausa/reativa no iFood o produto em CADA conta onde ele está vinculado, ANTES de gravar aqui. Quem chama já
 * conferiu que o usuário administra `lojaId` e que o produto é dessa loja. Se uma conta recusar, as que já
 * mudaram voltam ao estado anterior e o erro sobe (nada muda no Trailler). Devolve false quando não há o que
 * sincronizar. */
export async function sincronizarDisponibilidadeIfood(lojaId: string, produtoId: string, disponivel: boolean): Promise<boolean> {
  // sem o módulo Catálogo liberado não dá pra pausar no iFood: a mudança segue só aqui
  if (!moduloIfoodAtivo("catalog")) return false;
  const alvos = await alvosDoProduto(lojaId, produtoId);
  if (alvos.length === 0) return false;

  const mudados: AlvoPausa[] = [];
  try {
    for (const a of alvos) {
      await ifoodPatch(a.conexao, `/catalog/v2.0/merchants/${a.merchantId}/items/status`, {
        itemId: a.itemId,
        status: disponivel ? "AVAILABLE" : "UNAVAILABLE",
      });
      mudados.push(a);
    }
  } catch (e) {
    for (const a of mudados) {
      await ifoodPatch(a.conexao, `/catalog/v2.0/merchants/${a.merchantId}/items/status`, {
        itemId: a.itemId,
        status: disponivel ? "UNAVAILABLE" : "AVAILABLE",
      }).catch((e2) => console.error("[ifood] não desfez a pausa na conta", a.conexao, e2 instanceof Error ? e2.message : e2));
    }
    throw e;
  }
  return true;
}
