import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { sincronizarDisponibilidadePorConta, type ResultadoConta } from "@/lib/ifood/pausar-item";

/** Motivo de cada pausa numa conta (`marketplace_pausas`). Regra: repor estoque só desfaz pausa de motivo "estoque"; pausa
 * manual fica. Sem a tabela (migration não aplicada) o registro é ignorado e a pausa em si continua funcionando. */
export async function registrarPausaManual(lojaId: string, produtoId: string, disponivel: boolean, contas: ResultadoConta[], usuarioId: string) {
  const ids = contas.filter((c) => c.estado === "confirmado").map((c) => c.conexaoId);
  if (ids.length === 0) return;
  const db = createServiceRoleClient();
  const { error } = disponivel
    ? await db.from("marketplace_pausas").delete().eq("produto_id", produtoId).in("integracao_id", ids)
    : await db.from("marketplace_pausas").upsert(ids.map((id) => ({ loja_id: lojaId, produto_id: produtoId, integracao_id: id, motivo: "manual", usuario_id: usuarioId })), { onConflict: "produto_id,integracao_id" });
  if (error) console.error("[pausas] não registrou", error.message);
}

export interface PublicadoSemEstoque {
  produtoId: string;
  nome: string;
  semEstoque: boolean;
  pausadoNoCardapio: boolean;
  /** manual = não dá pra agir por aqui */
  contas: { id: string; nome: string; pausa: "manual" | "estoque" | null; manual?: boolean }[];
}

/** Produtos publicados em contas que estão sem estoque (unidade ou ingrediente), mais os que ainda estão pausados por falta. */
export async function listarPublicadosSemEstoque(lojaId: string): Promise<PublicadoSemEstoque[] | null> {
  const db = createServiceRoleClient();
  const [vinc, contas, saldos, insumos, pausas] = await Promise.all([
    db.from("produto_vinculos_externos").select("produto_id, integracao_id").eq("loja_id", lojaId).eq("tipo", "item").neq("origem", "sugerido"),
    db.from("loja_integracoes").select("id, nome_curto, merchant_nome, provedor, status").eq("loja_id", lojaId),
    db.from("estoque_produtos").select("produto_id").eq("loja_id", lojaId).eq("ativo", true).lte("saldo", 0),
    db.rpc("insumos_indisponiveis", { p_loja_id: lojaId }),
    db.from("marketplace_pausas").select("produto_id, integracao_id, motivo").eq("loja_id", lojaId),
  ]);
  if (vinc.error || pausas.error) return null;
  const fora = new Set<string>([...(saldos.data ?? []).map((s) => s.produto_id as string), ...(((insumos.data as { produtos?: string[] } | null)?.produtos) ?? [])]);
  const noventaENove = (contas.data ?? []).filter((c) => c.provedor === "99food" && c.status === "conectada").map((c) => ({ id: c.id as string, nome: `${(c.nome_curto as string | null)?.trim() || (c.merchant_nome as string | null)?.trim() || "99Food"} (99Food: ajuste direto lá)`, pausa: null, manual: true }));
  const nomeConta = new Map((contas.data ?? []).filter((c) => c.provedor === "ifood").map((c) => [c.id as string, (c.nome_curto as string | null)?.trim() || (c.merchant_nome as string | null)?.trim() || "Conta do iFood"]));
  const motivo = new Map((pausas.data ?? []).map((p) => [`${p.produto_id}|${p.integracao_id}`, p.motivo as "manual" | "estoque"]));
  const porProduto = new Map<string, string[]>();
  for (const v of vinc.data ?? []) {
    if (!nomeConta.has(v.integracao_id as string)) continue;
    porProduto.set(v.produto_id as string, [...(porProduto.get(v.produto_id as string) ?? []), v.integracao_id as string]);
  }
  const ids = [...porProduto.keys()].filter((id) => fora.has(id) || porProduto.get(id)!.some((c) => motivo.get(`${id}|${c}`) === "estoque"));
  if (ids.length === 0) return [];
  const { data: produtos } = await db.from("produtos").select("id, nome, disponivel_hoje").eq("loja_id", lojaId).in("id", ids);
  return (produtos ?? []).map((p) => ({
    produtoId: p.id as string,
    nome: p.nome as string,
    semEstoque: fora.has(p.id as string),
    pausadoNoCardapio: !p.disponivel_hoje,
    contas: [...porProduto.get(p.id as string)!.map((c) => ({ id: c, nome: nomeConta.get(c)!, pausa: motivo.get(`${p.id}|${c}`) ?? null })), ...noventaENove],
  }));
}

/** Botão do lojista (nada é automático). Pausa por falta nunca sobrescreve pausa manual; reativar só mexe nas de "estoque". */
export async function agirPorEstoque(lojaId: string, produtoId: string, acao: "pausar" | "reativar", usuarioId: string): Promise<ResultadoConta[] | string> {
  const lista = await listarPublicadosSemEstoque(lojaId);
  if (!lista) return "Recurso ainda não disponível neste ambiente.";
  const item = lista.find((p) => p.produtoId === produtoId);
  if (!item) return "Este produto não está na lista.";
  const db = createServiceRoleClient();
  if (acao === "pausar") {
    const alvo = item.contas.filter((c) => !c.pausa && !c.manual).map((c) => c.id);
    const r = await sincronizarDisponibilidadePorConta(lojaId, produtoId, false, alvo);
    const ok = r.filter((c) => c.estado === "confirmado").map((c) => ({ loja_id: lojaId, produto_id: produtoId, integracao_id: c.conexaoId, motivo: "estoque", usuario_id: usuarioId }));
    if (ok.length) await db.from("marketplace_pausas").upsert(ok, { onConflict: "produto_id,integracao_id", ignoreDuplicates: true });
    return r;
  }
  if (item.semEstoque) return "O produto continua sem estoque.";
  if (item.pausadoNoCardapio) return "O produto está pausado no cardápio. Reative lá primeiro.";
  const alvo = item.contas.filter((c) => c.pausa === "estoque").map((c) => c.id);
  const r = await sincronizarDisponibilidadePorConta(lojaId, produtoId, true, alvo);
  const ok = r.filter((c) => c.estado === "confirmado").map((c) => c.conexaoId);
  if (ok.length) await db.from("marketplace_pausas").delete().eq("produto_id", produtoId).eq("motivo", "estoque").in("integracao_id", ok);
  return r;
}
