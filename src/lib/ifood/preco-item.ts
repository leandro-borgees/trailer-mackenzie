// Preço e status de um produto já no iFood: por conta vinculada (mudança de preço no Cardápio), por canal e em lote.
// Só servidor. A mudança local nunca depende destes resultados (mesmo contrato de pausar-item.ts).
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { comoConexaoId } from "@/lib/integracoes/conexoes";
import { ifoodFetch, ifoodPatch } from "./client";
import { ErroIfood } from "./config";
import { moduloIfoodAtivo } from "./modulos";
import { resolverFonte } from "./importar-cardapio";
import type { ResultadoConta } from "./pausar-item";
import type { CanalParaIfood } from "./catalogo-escrita";
import { corpoPrecoItem, corpoStatusItem } from "./preco-status";
import { atualizarEmLote, type MudancaLote, type ResultadoLote } from "./lote-catalogo";
import { traduzirErroIfood } from "./erros-catalogo";
import { repetirSeTemporario } from "./repetir";

const m = (merchantId: string) => `/catalog/v2.0/merchants/${merchantId}`;

/** Preço base do produto no iFood (PATCH /items/price) em CADA conta vinculada, com resultado por conta. Produto com
 * tamanhos precisa reenviar o item (os preços dos tamanhos são opções): vira "manual" com o aviso. */
export async function sincronizarPrecoPorConta(lojaId: string, produtoId: string): Promise<ResultadoConta[]> {
  const supabase = createServiceRoleClient();
  const { data: p } = await supabase.from("produtos").select("id, preco, ifood_item_id, produto_tamanhos(id)").eq("id", produtoId).eq("loja_id", lojaId).maybeSingle();
  if (!p) return [];
  const temTamanhos = ((p.produto_tamanhos as unknown[] | null) ?? []).length > 0;
  const { data: vinculos } = await supabase.from("produto_vinculos_externos").select("integracao_id, item_externo_id").eq("loja_id", lojaId).eq("produto_id", produtoId).eq("tipo", "item");
  const { data: contas } = await supabase.from("loja_integracoes").select("id, merchant_id, status, nome_curto, merchant_nome").eq("loja_id", lojaId).eq("provedor", "ifood");
  const porId = new Map((contas ?? []).map((c) => [c.id as string, c]));
  const itens = new Map<string, string>((vinculos ?? []).map((v) => [v.integracao_id as string, v.item_externo_id as string]));
  if (itens.size === 0 && (contas ?? []).length === 1 && p.ifood_item_id) itens.set(contas![0].id as string, p.ifood_item_id as string);

  const nome = (c?: { nome_curto?: string | null; merchant_nome?: string | null }) => c?.nome_curto?.trim() || c?.merchant_nome?.trim() || "Conta do iFood";
  const resultados: ResultadoConta[] = [];
  for (const [conexaoId, itemId] of itens) {
    const c = porId.get(conexaoId);
    if (!c) continue;
    const base = { conexaoId, conta: nome(c) };
    if (c.status !== "conectada" || !c.merchant_id) {
      resultados.push({ ...base, estado: "manual", detalhe: "Conta desconectada: ajuste o preço direto no iFood." });
    } else if (!moduloIfoodAtivo("catalog")) {
      resultados.push({ ...base, estado: "manual", detalhe: "Esta conta não tem permissão de cardápio: ajuste o preço direto no iFood." });
    } else if (temTamanhos) {
      resultados.push({ ...base, estado: "manual", detalhe: 'Produto com tamanhos: use "Enviar ao iFood" para atualizar os preços.' });
    } else {
      try {
        await repetirSeTemporario(() => ifoodPatch(comoConexaoId(conexaoId), `${m(c.merchant_id as string)}/items/price`, corpoPrecoItem(itemId, Number(p.preco))));
        resultados.push({ ...base, estado: "confirmado" });
      } catch (e) {
        console.error("[ifood] preço por conta falhou", conexaoId, e instanceof Error ? e.message : e);
        resultados.push({ ...base, estado: "falhou", detalhe: traduzirErroIfood(e, "o preço")?.mensagem ?? "O iFood não aceitou o preço nesta conta. Tente de novo ou ajuste direto no iFood." });
      }
    }
  }
  return resultados;
}

/** Item do produto na conta FONTE (o que foi enviado/importado por ela). 409 claro se o produto não está no iFood. */
async function itemNaFonte(lojaId: string, produtoId: string) {
  const fonte = await resolverFonte(lojaId);
  const { data } = await createServiceRoleClient().from("produto_vinculos_externos").select("item_externo_id").eq("loja_id", lojaId).eq("integracao_id", fonte.id).eq("tipo", "item").eq("produto_id", produtoId).maybeSingle();
  if (!data?.item_externo_id) throw new ErroIfood('Este produto ainda não está no iFood: use "Enviar ao iFood" primeiro.', 409);
  return { fonte, conexao: comoConexaoId(fonte.id), itemId: data.item_externo_id as string };
}

/** Preço e/ou status diferentes por canal (Entrega, Cardápio Digital, Consumo no Local) para um produto já no iFood.
 * Os valores por canal vivem no iFood (o Trailler só guarda o preço base). */
export async function definirPrecoStatusPorCanal(lojaId: string, produtoId: string, canais: CanalParaIfood[]): Promise<void> {
  if (canais.length === 0) throw new ErroIfood("Escolha ao menos um canal.", 400);
  const { fonte, conexao, itemId } = await itemNaFonte(lojaId, produtoId);
  const { data: p } = await createServiceRoleClient().from("produtos").select("preco, disponivel_hoje").eq("id", produtoId).eq("loja_id", lojaId).maybeSingle();
  if (!p) throw new ErroIfood("Produto não encontrado nesta loja.", 404);
  const precos = canais.filter((c) => c.preco !== undefined).map((c) => ({ contexto: c.contexto, preco: c.preco as number }));
  const status = canais.filter((c) => c.disponivel !== undefined).map((c) => ({ contexto: c.contexto, disponivel: c.disponivel as boolean }));
  if (precos.length) await repetirSeTemporario(() => ifoodPatch(conexao, `${m(fonte.merchant_id)}/items/price`, corpoPrecoItem(itemId, Number(p.preco), precos)));
  if (status.length) await repetirSeTemporario(() => ifoodPatch(conexao, `${m(fonte.merchant_id)}/items/status`, corpoStatusItem(itemId, !!p.disponivel_hoje, status)));
}

export interface PedidoLote {
  produtoId: string;
  preco?: number;
  disponivel?: boolean;
  contexto?: MudancaLote["contexto"];
}

/** Preço/status de vários produtos de uma vez. Só entram produtos que o Trailler enviou (têm externalCode `TRL-…`);
 * os demais voltam em `ignorados` para o lojista reenviar. */
export async function atualizarProdutosEmLote(lojaId: string, pedidos: PedidoLote[]): Promise<ResultadoLote & { ignorados: string[] }> {
  const fonte = await resolverFonte(lojaId);
  const conexao = comoConexaoId(fonte.id);
  const { data } = await createServiceRoleClient().from("produto_vinculos_externos").select("produto_id").eq("loja_id", lojaId).eq("integracao_id", fonte.id).eq("tipo", "item").eq("origem", "confirmado").in("produto_id", pedidos.map((p) => p.produtoId));
  const nossos = new Set((data ?? []).map((v) => v.produto_id as string));
  const ignorados = [...new Set(pedidos.filter((p) => !nossos.has(p.produtoId)).map((p) => p.produtoId))];
  const mudancas: MudancaLote[] = pedidos.filter((p) => nossos.has(p.produtoId)).map((p) => ({ externalCode: `TRL-${p.produtoId}`, preco: p.preco, disponivel: p.disponivel, contexto: p.contexto }));
  const base = m(fonte.merchant_id);
  const resultado = await atualizarEmLote(
    {
      enviar: (rota, corpo) => ifoodPatch<{ batchId: string }>(conexao, `${base}/products/${rota}`, corpo),
      consultar: (id) => ifoodFetch(conexao, `${base}/batch/${id}`),
    },
    mudancas,
  );
  return { ...resultado, ignorados };
}
