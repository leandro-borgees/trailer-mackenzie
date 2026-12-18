// Vínculo de itens externos (por conta) a produtos locais. Servidor apenas (service role).
// Regras: o item é identificado por (conexão, tipo, id do provedor); nome igual só vira SUGESTÃO e exige confirmação.
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { exigirConexaoDaLoja } from "./conexoes";

export interface VinculoLinha {
  itemExternoId: string;
  tipo: string;
  origem: string;
  produtoId: string;
  produtoNome: string;
}
export interface PendenciaItem {
  itemExternoId: string | null;
  nome: string;
  pedidos: number;
  quantidade: number;
  pedidoItemIds: string[];
  /** produtos locais com o MESMO NOME: só sugestão, o lojista confirma */
  sugestoes: { produtoId: string; nome: string }[];
}
export interface VinculosDaConta {
  vinculados: VinculoLinha[];
  pendentes: PendenciaItem[];
  produtos: { id: string; nome: string }[];
}

export async function listarVinculos(lojaId: string, conexaoId: string): Promise<VinculosDaConta> {
  await exigirConexaoDaLoja(conexaoId, lojaId);
  const sb = createServiceRoleClient();
  const [{ data: vincs, error: e1 }, { data: pend, error: e2 }, { data: prods, error: e3 }] = await Promise.all([
    sb.from("produto_vinculos_externos").select("item_externo_id, tipo, origem, produto_id, produtos(nome)").eq("loja_id", lojaId).eq("integracao_id", conexaoId).order("criado_em"),
    sb
      .from("estoque_sem_vinculo")
      .select("pedido_item_id, nome, quantidade, pedido_itens!inner(origem_item_id, pedidos!inner(integracao_id))")
      .eq("loja_id", lojaId)
      .is("resolvido_em", null),
    sb.from("produtos").select("id, nome").eq("loja_id", lojaId).eq("ativo", true).order("nome"),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  if (e3) throw e3;
  const produtos = (prods ?? []).map((p) => ({ id: p.id as string, nome: p.nome as string }));
  const porNome = new Map<string, { produtoId: string; nome: string }[]>();
  for (const p of produtos) {
    const k = p.nome.trim().toLowerCase();
    porNome.set(k, [...(porNome.get(k) ?? []), { produtoId: p.id, nome: p.nome }]);
  }
  const grupos = new Map<string, PendenciaItem>();
  type Linha = { pedido_item_id: string; nome: string; quantidade: number; pedido_itens: { origem_item_id: string | null; pedidos: { integracao_id: string | null } } };
  for (const r of (pend ?? []) as unknown as Linha[]) {
    if (r.pedido_itens.pedidos.integracao_id !== conexaoId) continue;
    const chave = r.pedido_itens.origem_item_id ?? `nome:${r.nome}`;
    const g = grupos.get(chave) ?? { itemExternoId: r.pedido_itens.origem_item_id, nome: r.nome, pedidos: 0, quantidade: 0, pedidoItemIds: [], sugestoes: porNome.get(r.nome.trim().toLowerCase()) ?? [] };
    g.pedidos++;
    g.quantidade += r.quantidade;
    g.pedidoItemIds.push(r.pedido_item_id);
    grupos.set(chave, g);
  }
  return {
    vinculados: ((vincs ?? []) as unknown as { item_externo_id: string; tipo: string; origem: string; produto_id: string; produtos: { nome: string } | null }[]).map((v) => ({
      itemExternoId: v.item_externo_id,
      tipo: v.tipo,
      origem: v.origem,
      produtoId: v.produto_id,
      produtoNome: v.produtos?.nome ?? "—",
    })),
    pendentes: [...grupos.values()],
    produtos,
  };
}

/** Confirma (ou troca) o vínculo de um item da conta. Vale só para pedidos NOVOS: o que já foi recebido não muda. */
export async function salvarVinculo(lojaId: string, conexaoId: string, itemExternoId: string, produtoId: string, usuarioId: string | null) {
  await exigirConexaoDaLoja(conexaoId, lojaId);
  const sb = createServiceRoleClient();
  const { data: produto } = await sb.from("produtos").select("id").eq("id", produtoId).eq("loja_id", lojaId).maybeSingle();
  if (!produto) throw new Error("Produto não encontrado nesta loja.");
  const { error } = await sb.from("produto_vinculos_externos").upsert(
    { loja_id: lojaId, integracao_id: conexaoId, tipo: "item", item_externo_id: itemExternoId, produto_id: produtoId, origem: "confirmado", confirmado_por: usuarioId, confirmado_em: new Date().toISOString() },
    { onConflict: "integracao_id,tipo,item_externo_id" },
  );
  if (error) throw error;
}

export async function removerVinculo(lojaId: string, conexaoId: string, itemExternoId: string) {
  await exigirConexaoDaLoja(conexaoId, lojaId);
  const { error } = await createServiceRoleClient().from("produto_vinculos_externos").delete().eq("loja_id", lojaId).eq("integracao_id", conexaoId).eq("tipo", "item").eq("item_externo_id", itemExternoId);
  if (error) throw error;
}
