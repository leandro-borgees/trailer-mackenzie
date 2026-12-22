// Preço e status dos complementos já publicados (PATCH /options/price e /options/status), só na conta fonte. Só servidor.
// Nome e foto exigem reenviar o item. Valores lidos do banco, nunca do cliente.
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { comoConexaoId } from "@/lib/integracoes/conexoes";
import { ifoodPatch } from "./client";
import { resolverFonte } from "./importar-cardapio";
import { corpoPrecoOpcao, corpoStatusOpcao } from "./preco-status";
import { traduzirErroIfood } from "./erros-catalogo";
import { repetirSeTemporario } from "./repetir";

/** Devolve as mensagens do que o iFood não aceitou (vazio = tudo certo ou nada a fazer). */
export async function sincronizarComplementos(lojaId: string, produtoId: string, precos: string[], status: string[]): Promise<string[]> {
  const supabase = createServiceRoleClient();
  const { count } = await supabase.from("produto_vinculos_externos").select("item_externo_id", { count: "exact", head: true }).eq("loja_id", lojaId).eq("produto_id", produtoId).eq("tipo", "item");
  if (!count) return []; // produto que não está no iFood
  const fonte = await resolverFonte(lojaId);
  const conexao = comoConexaoId(fonte.id);
  const base = `/catalog/v2.0/merchants/${fonte.merchant_id}/options`;
  // o produto já foi conferido contra a loja por quem chama; aqui só entram opções de grupos dele
  const { data, error } = await supabase.from("produto_opcoes").select("id, nome, preco, disponivel, ifood_opcao_id, produto_grupos!inner(produto_id)").eq("produto_grupos.produto_id", produtoId).in("id", [...precos, ...status]);
  if (error) throw error;
  const falhas: string[] = [];
  for (const o of data ?? []) {
    const optionId = o.ifood_opcao_id as string | null;
    if (!optionId) {
      falhas.push(`${o.nome}: ainda não está no iFood, use "Enviar ao iFood".`);
      continue;
    }
    try {
      if (precos.includes(o.id as string)) await repetirSeTemporario(() => ifoodPatch(conexao, `${base}/price`, corpoPrecoOpcao(optionId, Number(o.preco))));
      if (status.includes(o.id as string)) await repetirSeTemporario(() => ifoodPatch(conexao, `${base}/status`, corpoStatusOpcao(optionId, !!o.disponivel)));
    } catch (e) {
      console.error("[ifood] complemento não sincronizou", o.id, e instanceof Error ? e.message : e);
      falhas.push(`${o.nome}: ${traduzirErroIfood(e, "o complemento")?.mensagem ?? "o iFood não aceitou a mudança."}`);
    }
  }
  return falhas;
}
