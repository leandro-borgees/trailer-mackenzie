"use client";

// Gravações de compras e lançamentos (RLS e as RPCs conferem a loja no banco).
import { createClient } from "@/lib/supabase/client";

function conferir(error: { message: string; code?: string } | null) {
  // só a mensagem dos nossos `raise exception` (P0001) é texto para o lojista
  if (error) throw new Error(error.code === "P0001" ? error.message : "Não foi possível salvar. Confira os campos e tente de novo.");
}

export async function salvarFornecedor(lojaId: string, f: { id?: string; nome: string; contato: string | null; prazo_dias: number | null; ativo: boolean }) {
  const supabase = createClient();
  const { id, ...campos } = f;
  const r = id ? await supabase.from("fornecedores").update(campos).eq("id", id).eq("loja_id", lojaId) : await supabase.from("fornecedores").insert({ ...campos, loja_id: lojaId });
  conferir(r.error);
}

export async function salvarCompra(lojaId: string, id: string, c: { fornecedor_id: string | null; data: string; referencia: string; itens: unknown[] }) {
  const { error } = await createClient().rpc("compra_salvar", { p_loja_id: lojaId, p_id: id, p_fornecedor_id: c.fornecedor_id, p_data: c.data, p_referencia: c.referencia, p_itens: c.itens });
  conferir(error);
}

export async function receberCompra(id: string, atualizarCusto: boolean, vencimento: string | null, pago: boolean) {
  const { error } = await createClient().rpc("compra_receber", { p_id: id, p_atualizar_custo: atualizarCusto, p_vencimento: vencimento, p_pago: pago });
  conferir(error);
}

export async function cancelarCompra(id: string) {
  const { error } = await createClient().rpc("compra_cancelar", { p_id: id });
  conferir(error);
}

export async function criarLancamento(lojaId: string, l: { tipo: string; categoria: string; descricao: string; valor: number; vencimento: string; pago_em: string | null }) {
  const { error } = await createClient().from("lancamentos").insert({ ...l, loja_id: lojaId });
  conferir(error);
}

export async function atualizarLancamento(lojaId: string, id: string, campos: { pago_em?: string | null; cancelado_em?: string }) {
  const { error } = await createClient().from("lancamentos").update(campos).eq("id", id).eq("loja_id", lojaId);
  conferir(error);
}
