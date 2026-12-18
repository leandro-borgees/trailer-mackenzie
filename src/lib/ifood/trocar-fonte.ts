// Troca de fonte do catálogo: prévia (sem gravar) e confirmação atômica. Nada local é apagado: produtos, ids, estoque,
// ficha e vínculos dos pedidos antigos ficam; o que não vier da nova fonte fica "para revisão".
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { ErroIfood } from "./config";
import { contasCatalogo, lerCatalogoDaConta, resolverFonte } from "./importar-cardapio";

export interface PreviaTroca {
  atual: { id: string; nome: string } | null;
  nova: { id: string; nome: string };
  /** itens da nova fonte que já estão ligados a um produto local */
  vinculados: { item: string; produto: string }[];
  /** itens da nova fonte sem vínculo; "sugestao" = existe produto local de mesmo nome (precisa confirmar) */
  semVinculo: { itemId: string; item: string; sugestao: { id: string; nome: string } | null }[];
  /** produtos locais ligados à fonte atual que a nova não cobre: ficam para revisão, nada é removido */
  paraRevisao: string[];
}

export async function previaTroca(lojaId: string, novaId: string): Promise<PreviaTroca> {
  const contas = await contasCatalogo(lojaId);
  const nova = contas.find((c) => c.id === novaId);
  if (!nova) throw new ErroIfood("Essa conta não está conectada ou não é do iFood desta loja.", 409);
  let atual: { id: string; nome: string } | null = null;
  try {
    const f = await resolverFonte(lojaId);
    atual = { id: f.id, nome: f.nome };
  } catch {
    atual = null;
  }
  const catalogo = await lerCatalogoDaConta(nova);
  const sb = createServiceRoleClient();
  const [{ data: daNova }, { data: daAtual }, { data: locais }] = await Promise.all([
    sb.from("produto_vinculos_externos").select("item_externo_id, produto_id, produtos(nome)").eq("loja_id", lojaId).eq("integracao_id", novaId).eq("tipo", "item"),
    atual
      ? sb.from("produto_vinculos_externos").select("produto_id, produtos(nome)").eq("loja_id", lojaId).eq("integracao_id", atual.id).eq("tipo", "item")
      : Promise.resolve({ data: [] as unknown[] }),
    sb.from("produtos").select("id, nome").eq("loja_id", lojaId),
  ]);
  const ligados = new Map(((daNova ?? []) as unknown as { item_externo_id: string; produto_id: string; produtos: { nome: string } | null }[]).map((v) => [v.item_externo_id, v]));
  const porNome = new Map((locais ?? []).map((p) => [String(p.nome).trim().toLowerCase(), { id: p.id as string, nome: p.nome as string }]));
  const cobertos = new Set(((daNova ?? []) as unknown as { produto_id: string }[]).map((v) => v.produto_id));
  const vinculados: PreviaTroca["vinculados"] = [];
  const semVinculo: PreviaTroca["semVinculo"] = [];
  for (const p of catalogo.produtos) {
    const v = ligados.get(p.ifood_item_id);
    if (v) vinculados.push({ item: p.nome, produto: v.produtos?.nome ?? "—" });
    else semVinculo.push({ itemId: p.ifood_item_id, item: p.nome, sugestao: porNome.get(p.nome.trim().toLowerCase()) ?? null });
  }
  const paraRevisao = ((daAtual ?? []) as unknown as { produto_id: string; produtos: { nome: string } | null }[])
    .filter((v) => !cobertos.has(v.produto_id))
    .map((v) => v.produtos?.nome ?? "—");
  return { atual, nova: { id: nova.id, nome: nova.nome }, vinculados, semVinculo, paraRevisao: [...new Set(paraRevisao)] };
}
