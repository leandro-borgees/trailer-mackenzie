import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { ifoodPatch } from "@/lib/ifood/client";
import { moduloIfoodAtivo } from "@/lib/ifood/modulos";
import { comoConexaoId } from "@/lib/integracoes/conexoes";

export type EstadoConta = "confirmado" | "falhou" | "manual";
export interface ResultadoConta {
  conexaoId: string;
  conta: string;
  estado: EstadoConta;
  /** o que fazer / o que houve (mostrado ao lojista) */
  detalhe?: string;
}

/** Pausa/reativa o produto em CADA conta do iFood onde ele está vinculado e devolve o resultado POR CONTA: uma conta que
 * falha não desfaz nem bloqueia as outras. "manual" = a conta está vinculada mas não dá pra agir por aqui (desconectada
 * ou módulo Catálogo não liberado): o lojista precisa fazer lá. A mudança local nunca depende deste resultado. */
export async function sincronizarDisponibilidadePorConta(lojaId: string, produtoId: string, disponivel: boolean, somente?: string[]): Promise<ResultadoConta[]> {
  const supabase = createServiceRoleClient();
  const { data: vinculos } = await supabase.from("produto_vinculos_externos").select("integracao_id, item_externo_id").eq("loja_id", lojaId).eq("produto_id", produtoId).eq("tipo", "item");
  const { data: contas } = await supabase.from("loja_integracoes").select("id, merchant_id, status, nome_curto, merchant_nome").eq("loja_id", lojaId).eq("provedor", "ifood");
  const porId = new Map((contas ?? []).map((c) => [c.id as string, c]));
  const nome = (c?: { nome_curto?: string | null; merchant_nome?: string | null }) => c?.nome_curto?.trim() || c?.merchant_nome?.trim() || "Conta do iFood";
  const comCatalogo = moduloIfoodAtivo("catalog");

  const resultados: ResultadoConta[] = [];
  const itens = new Map<string, string>((vinculos ?? []).map((v) => [v.integracao_id as string, v.item_externo_id as string]));
  // loja com uma conta só e produto antigo (coluna ifood_item_id)
  if (itens.size === 0 && (contas ?? []).length === 1) {
    const { data: p } = await supabase.from("produtos").select("ifood_item_id").eq("id", produtoId).eq("loja_id", lojaId).maybeSingle();
    if (p?.ifood_item_id) itens.set(contas![0].id as string, p.ifood_item_id as string);
  }
  for (const [conexaoId, itemId] of itens) {
    if (somente && !somente.includes(conexaoId)) continue;
    const c = porId.get(conexaoId);
    if (!c) continue;
    const base = { conexaoId, conta: nome(c) };
    if (c.status !== "conectada" || !c.merchant_id) {
      resultados.push({ ...base, estado: "manual", detalhe: "Conta desconectada: ajuste o item direto no iFood." });
      continue;
    }
    if (!comCatalogo) {
      resultados.push({ ...base, estado: "manual", detalhe: "Esta conta não tem permissão de cardápio: ajuste o item direto no iFood." });
      continue;
    }
    try {
      await ifoodPatch(comoConexaoId(conexaoId), `/catalog/v2.0/merchants/${c.merchant_id}/items/status`, { itemId, status: disponivel ? "AVAILABLE" : "UNAVAILABLE" });
      resultados.push({ ...base, estado: "confirmado" });
    } catch (e) {
      console.error("[ifood] pausa por conta falhou", conexaoId, e instanceof Error ? e.message : e);
      resultados.push({ ...base, estado: "falhou", detalhe: "O iFood não aceitou a mudança nesta conta. Tente de novo ou ajuste direto no iFood." });
    }
  }
  return resultados;
}

/** Versão que lança se alguma conta falhar (usada pelo assistente, que prefere não mudar nada a mudar pela metade). */
export async function sincronizarDisponibilidadeIfood(lojaId: string, produtoId: string, disponivel: boolean): Promise<boolean> {
  const r = await sincronizarDisponibilidadePorConta(lojaId, produtoId, disponivel);
  const ruim = r.find((x) => x.estado === "falhou");
  if (ruim) throw new Error(`${ruim.conta}: ${ruim.detalhe}`);
  return r.some((x) => x.estado === "confirmado");
}
