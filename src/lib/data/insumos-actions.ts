"use client";

import { codigoDoVinculo } from "@/lib/pedidos/codigo";

// Escritas de ingredientes e ficha técnica: todas por RPC, que confere no banco se o usuário é admin da loja.
import type { Unidade } from "@/lib/insumos/calculo";

async function rpc(nome: string, args: Record<string, unknown>): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const { error } = await createClient().rpc(nome, args);
  if (error) throw new Error(error.message);
}

/** `contagem`, `minimo` e `custo` vão na `unidade` informada (custo = R$ por 1 unidade dela). */
export const salvarIngrediente = (lojaId: string, id: string | null, nome: string, unidade: Unidade, contagem: number | null, minimo: number | null, custo: number | null) =>
  rpc("ingrediente_salvar", { p_loja_id: lojaId, p_id: id, p_nome: nome, p_unidade: unidade, p_contagem: contagem, p_minimo: minimo, p_custo: custo });

export const removerIngrediente = (id: string) => rpc("ingrediente_remover", { p_id: id });

/** `chave` é gerada por formulário aberto: reenviar com a mesma chave não duplica a movimentação. */
export const movimentarIngrediente = (
  id: string,
  tipo: "entrada" | "perda" | "ajuste",
  quantidade: number,
  unidade: Unidade,
  embalagens: number | null,
  motivo: string,
  chave: string,
  saldoVisto: number | null,
) => rpc("ingrediente_movimentar", { p_id: id, p_tipo: tipo, p_quantidade: quantidade, p_unidade: unidade, p_embalagens: embalagens, p_motivo: motivo, p_chave: chave, p_saldo_visto: saldoVisto });

export const salvarFicha = (produtoId: string, linhas: { ingrediente_id: string; tamanho_id: string | null; opcao_id: string | null; quantidade: number; unidade: Unidade }[]) =>
  rpc("ficha_salvar", { p_produto_id: produtoId, p_linhas: linhas });

export const definirControle = (produtoId: string, modo: "sem" | "pronto" | "ficha", contagem: number | null) =>
  rpc("produto_controle_definir", { p_produto_id: produtoId, p_modo: modo, p_contagem: contagem });

export const resolverCancelamentoInsumos = (pedidoId: string, destino: "retorno" | "perda") =>
  rpc("insumos_resolver_cancelamento", { p_pedido_id: pedidoId, p_destino: destino });

export interface MovimentoIngrediente {
  id: number;
  tipo: string;
  delta: number;
  saldoDepois: number;
  motivo: string;
  pedidoId: string | null;
  codigo: string | null;
  porUsuario: boolean;
  criadoEm: string;
}

export async function listarMovimentosIngrediente(id: string): Promise<MovimentoIngrediente[]> {
  const { createClient } = await import("@/lib/supabase/client");
  const { data, error } = await createClient()
    .from("ingrediente_movimentos")
    .select("id, tipo, delta, saldo_depois, motivo, pedido_id, usuario_id, criado_em, pedidos(numero, origem, origem_codigo)")
    .eq("ingrediente_id", id)
    .order("id", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return data.map((m) => ({
    id: m.id,
    tipo: m.tipo,
    delta: Number(m.delta),
    saldoDepois: Number(m.saldo_depois),
    motivo: m.motivo,
    pedidoId: m.pedido_id,
    codigo: m.pedido_id ? codigoDoVinculo(m.pedido_id, m.pedidos) : null,
    porUsuario: !!m.usuario_id,
    criadoEm: m.criado_em,
  }));
}

export async function salvarRendimento(produtoId: string, rende: number | null) {
  const { createClient } = await import("@/lib/supabase/client");
  const { error } = await createClient().from("produtos").update({ receita_rende: rende }).eq("id", produtoId).select("id").single();
  if (error) throw new Error("A ficha foi salva, mas o rendimento não. Tente salvar de novo.");
}
