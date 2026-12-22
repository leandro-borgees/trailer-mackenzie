// Vínculo de itens externos (por conta) a produtos locais. Servidor apenas (service role).
// Regras: o item é identificado por (conexão, tipo, id do provedor); nome igual só vira SUGESTÃO e exige confirmação.
import { modoDemo } from "@/lib/mock/demo/modo";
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
  /** adicionais que vieram no 1º pedido pendente (o que será regularizado) */
  opcoesDoPrimeiro: string[];
  /** produtos locais com o MESMO NOME: só sugestão, o lojista confirma */
  sugestoes: { produtoId: string; nome: string }[];
}
/** opção (ou o próprio item, pra tamanho) vista em pedidos, que pode apontar pra um tamanho ou adicional daqui */
export interface VariacaoExterna {
  chave: string;
  item: string;
  opcao: string | null;
  produtoId: string;
  /** "tamanho:<id>" | "opcao:<id>" | null */
  alvo: string | null;
}
export interface ProdutoVinculavel {
  id: string;
  nome: string;
  tamanhos: { id: string; nome: string }[];
  opcoes: { id: string; nome: string }[];
}

export interface VinculosDaConta {
  variacoes: VariacaoExterna[];
  vinculados: VinculoLinha[];
  pendentes: PendenciaItem[];
  produtos: ProdutoVinculavel[];
}

export async function listarVinculos(lojaId: string, conexaoId: string): Promise<VinculosDaConta> {
  if (modoDemo) return (await import("@/lib/mock/demo/gestao")).demoVinculos;
  await exigirConexaoDaLoja(conexaoId, lojaId);
  const sb = createServiceRoleClient();
  const [{ data: vincs, error: e1 }, { data: pend, error: e2 }, { data: prods, error: e3 }] = await Promise.all([
    sb.from("produto_vinculos_externos").select("item_externo_id, tipo, origem, produto_id, tamanho_id, opcao_id, produtos(nome)").eq("loja_id", lojaId).eq("integracao_id", conexaoId).order("criado_em"),
    sb
      .from("estoque_sem_vinculo")
      .select("pedido_item_id, nome, quantidade, pedido_itens!inner(origem_item_id, opcoes, pedidos!inner(integracao_id))")
      .eq("loja_id", lojaId)
      .is("resolvido_em", null),
    sb.from("produtos").select("id, nome, produto_tamanhos(id, nome), produto_grupos(produto_opcoes(id, nome))").eq("loja_id", lojaId).eq("ativo", true).order("nome"),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  if (e3) throw e3;
  const produtos: ProdutoVinculavel[] = (prods ?? []).map((p) => ({
    id: p.id as string,
    nome: p.nome as string,
    tamanhos: (p.produto_tamanhos ?? []) as { id: string; nome: string }[],
    opcoes: ((p.produto_grupos ?? []) as { produto_opcoes: { id: string; nome: string }[] | null }[]).flatMap((g) => g.produto_opcoes ?? []),
  }));
  const porNome = new Map<string, { produtoId: string; nome: string }[]>();
  for (const p of produtos) {
    const k = p.nome.trim().toLowerCase();
    porNome.set(k, [...(porNome.get(k) ?? []), { produtoId: p.id, nome: p.nome }]);
  }
  const grupos = new Map<string, PendenciaItem>();
  type Linha = { pedido_item_id: string; nome: string; quantidade: number; pedido_itens: { origem_item_id: string | null; opcoes: { nome: string; quantidade: number }[] | null; pedidos: { integracao_id: string | null } } };
  for (const r of (pend ?? []) as unknown as Linha[]) {
    if (r.pedido_itens.pedidos.integracao_id !== conexaoId) continue;
    const chave = r.pedido_itens.origem_item_id ?? `nome:${r.nome}`;
    const g = grupos.get(chave) ?? { itemExternoId: r.pedido_itens.origem_item_id, nome: r.nome, pedidos: 0, quantidade: 0, pedidoItemIds: [], opcoesDoPrimeiro: (r.pedido_itens.opcoes ?? []).map((o) => `${o.quantidade}x ${o.nome}`), sugestoes: porNome.get(r.nome.trim().toLowerCase()) ?? [] };
    g.pedidos++;
    g.quantidade += r.quantidade;
    g.pedidoItemIds.push(r.pedido_item_id);
    grupos.set(chave, g);
  }
  type Vinc = { item_externo_id: string; tipo: string; produto_id: string; tamanho_id: string | null; opcao_id: string | null };
  const todos = (vincs ?? []) as unknown as Vinc[];
  const alvoDe = new Map(todos.filter((v) => v.tipo !== "item").map((v) => [v.item_externo_id, v.tipo === "tamanho" ? `tamanho:${v.tamanho_id}` : `opcao:${v.opcao_id}`]));
  const produtoDoItem = new Map(todos.filter((v) => v.tipo === "item").map((v) => [v.item_externo_id, v.produto_id]));
  const comVariacao = new Map(produtos.filter((p) => p.tamanhos.length + p.opcoes.length > 0).map((p) => [p.id, p]));
  const { data: recentes, error: e4 } = await sb
    .from("pedido_itens")
    .select("nome_produto_no_momento, origem_item_id, opcoes, pedidos!inner(loja_id, integracao_id, criado_em)")
    .eq("pedidos.loja_id", lojaId)
    .eq("pedidos.integracao_id", conexaoId)
    .not("origem_item_id", "is", null)
    .gte("pedidos.criado_em", new Date(Date.now() - 60 * 86_400_000).toISOString())
    .limit(1000);
  if (e4) throw e4;
  const variacoes = new Map<string, VariacaoExterna>();
  for (const i of (recentes ?? []) as unknown as { nome_produto_no_momento: string; origem_item_id: string; opcoes: { id_externo?: string; nome: string }[] | null }[]) {
    const produtoId = produtoDoItem.get(i.origem_item_id);
    const produto = produtoId ? comVariacao.get(produtoId) : undefined;
    if (!produto) continue;
    const linha = (chave: string, opcao: string | null) => variacoes.set(chave, { chave, item: i.nome_produto_no_momento, opcao, produtoId: produto.id, alvo: alvoDe.get(chave) ?? null });
    if (produto.tamanhos.length > 0) linha(`${i.origem_item_id}>`, null);
    for (const o of i.opcoes ?? []) if (o.id_externo) linha(`${i.origem_item_id}>${o.id_externo}`, o.nome);
  }

  return {
    variacoes: [...variacoes.values()],
    vinculados: ((vincs ?? []) as unknown as { item_externo_id: string; tipo: string; origem: string; produto_id: string; produtos: { nome: string } | null }[]).filter((v) => v.tipo === "item").map((v) => ({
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

/** Liga uma opção (ou o próprio item) da conta a um tamanho ou adicional do produto daqui. `alvo` nulo desfaz. */
export async function salvarVariacao(lojaId: string, conexaoId: string, chave: string, produtoId: string, alvo: string | null, usuarioId: string | null) {
  await exigirConexaoDaLoja(conexaoId, lojaId);
  const sb = createServiceRoleClient();
  const [itemExterno, opcaoExterna] = chave.split(">");
  if (!itemExterno || opcaoExterna === undefined) throw new Error("Chave inválida.");
  // o produto tem que ser o que o item está ligado nesta conta, e o tamanho/adicional tem que ser dele
  const { data: item } = await sb.from("produto_vinculos_externos").select("produto_id").eq("loja_id", lojaId).eq("integracao_id", conexaoId).eq("tipo", "item").eq("item_externo_id", itemExterno).maybeSingle();
  if (item?.produto_id !== produtoId) throw new Error("Vincule primeiro o item a este produto.");
  if (!alvo) {
    const { error } = await sb.from("produto_vinculos_externos").delete().eq("loja_id", lojaId).eq("integracao_id", conexaoId).in("tipo", ["tamanho", "opcao"]).eq("item_externo_id", chave);
    if (error) throw error;
    return;
  }
  const [tipo, id] = alvo.split(":");
  if (tipo === "tamanho") {
    const { data } = await sb.from("produto_tamanhos").select("id").eq("id", id).eq("produto_id", produtoId).maybeSingle();
    if (!data) throw new Error("Tamanho não é deste produto.");
  } else if (tipo === "opcao" && opcaoExterna) {
    const { data } = await sb.from("produto_opcoes").select("id, produto_grupos!inner(produto_id)").eq("id", id).eq("produto_grupos.produto_id", produtoId).maybeSingle();
    if (!data) throw new Error("Adicional não é deste produto.");
  } else throw new Error("Escolha inválida.");
  // trocar de tipo (tamanho <-> adicional) muda a chave única: apaga antes
  const { error: e1 } = await sb.from("produto_vinculos_externos").delete().eq("loja_id", lojaId).eq("integracao_id", conexaoId).in("tipo", ["tamanho", "opcao"]).eq("item_externo_id", chave);
  if (e1) throw e1;
  const { error } = await sb.from("produto_vinculos_externos").insert({
    loja_id: lojaId, integracao_id: conexaoId, tipo, item_externo_id: chave, produto_id: produtoId,
    tamanho_id: tipo === "tamanho" ? id : null, opcao_id: tipo === "opcao" ? id : null,
    origem: "confirmado", confirmado_por: usuarioId, confirmado_em: new Date().toISOString(),
  });
  if (error) throw error;
}
