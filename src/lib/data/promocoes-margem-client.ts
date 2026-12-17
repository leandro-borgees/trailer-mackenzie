"use client";

// Custos, simulações salvas e resultados das promoções (migration 2026-12-20). Tudo passa pela RLS de admin da loja.
import { createClient } from "@/lib/supabase/client";

export interface CustoCadastrado {
  produto_id: string;
  tamanho_nome: string;
  insumos: number;
  embalagem: number | null;
  outros: number | null;
}

export interface DadosRascunho {
  tamanho: string;
  modo: "preco" | "reais" | "percentual";
  valor: string;
  insumos: string;
  embalagem: string;
  outros: string;
  taxaModo: "" | "incluida" | "percentual";
  taxa: string;
  referencia: string;
  cenario: string;
}

export interface Rascunho {
  id: string;
  produto_id: string;
  nome: string;
  dados: DadosRascunho;
}

/** `disponivel: false` = as tabelas ainda não existem ou a consulta falhou: a simulação funciona, só não salva. */
export async function carregarMargem(lojaId: string): Promise<{ disponivel: boolean; custos: CustoCadastrado[]; rascunhos: Rascunho[] }> {
  const supabase = createClient();
  const [c, r] = await Promise.all([
    supabase.from("produto_custos").select("produto_id, tamanho_nome, insumos, embalagem, outros").eq("loja_id", lojaId),
    supabase.from("promocao_rascunhos").select("id, produto_id, nome, dados").eq("loja_id", lojaId).order("atualizado_em", { ascending: false }),
  ]);
  if (c.error || r.error) {
    console.error(c.error ?? r.error);
    return { disponivel: false, custos: [], rascunhos: [] };
  }
  const num = (v: unknown) => (v === null ? null : Number(v));
  return {
    disponivel: true,
    custos: c.data.map((x) => ({ ...x, insumos: Number(x.insumos), embalagem: num(x.embalagem), outros: num(x.outros) })) as CustoCadastrado[],
    rascunhos: r.data as Rascunho[],
  };
}

export async function salvarRascunho(lojaId: string, id: string | null, produtoId: string, nome: string, dados: DadosRascunho): Promise<Rascunho> {
  const supabase = createClient();
  const linha = { loja_id: lojaId, produto_id: produtoId, nome, dados, atualizado_em: new Date().toISOString() };
  const q = id ? supabase.from("promocao_rascunhos").update(linha).eq("loja_id", lojaId).eq("id", id) : supabase.from("promocao_rascunhos").insert(linha);
  const { data, error } = await q.select("id, produto_id, nome, dados").single();
  if (error) throw error;
  return data as Rascunho;
}

export async function excluirRascunho(lojaId: string, id: string): Promise<void> {
  const { error } = await createClient().from("promocao_rascunhos").delete().eq("loja_id", lojaId).eq("id", id);
  if (error) throw error;
}

export async function salvarCusto(lojaId: string, custo: CustoCadastrado): Promise<void> {
  const { error } = await createClient()
    .from("produto_custos")
    .upsert({ ...custo, loja_id: lojaId, atualizado_em: new Date().toISOString() });
  if (error) throw error;
}

export interface GrupoResultado {
  promocao_id: string;
  promocao_nome: string;
  percentual: number;
  produto_id: string;
  produto: string;
  tamanho: string;
  pedidos: number;
  unidades: number;
  receita: number;
  desconto: number;
  unidades_com_custo: number;
  receita_com_custo: number;
  custo: number;
  taxa: number | null;
  unidades_sem_taxa: number;
  unidades_taxa_aguardando: number;
  unidades_complemento_pago: number;
  unidades_canceladas: number;
  pedidos_cancelados: number;
  estornos_feitos: number;
  estornos_pendentes: number;
}

export interface Resultados {
  grupos: GrupoResultado[];
  sem_vinculo: { com_desconto: number; sem_registro: number };
}

export async function buscarResultados(lojaId: string, de: Date, ate: Date): Promise<Resultados> {
  const { data, error } = await createClient().rpc("promocao_resultados", { p_loja_id: lojaId, p_de: de.toISOString(), p_ate: ate.toISOString() });
  if (error) throw error;
  return data as Resultados;
}

type Faixa = { de: string; ate: string; unidades: number; receita: number };

export async function buscarComparativo(lojaId: string, produtoId: string, de: Date, ate: Date): Promise<{ atual: Faixa; anterior: Faixa }> {
  const { data, error } = await createClient().rpc("promocao_comparativo", { p_loja_id: lojaId, p_produto_id: produtoId, p_de: de.toISOString(), p_ate: ate.toISOString() });
  if (error) throw error;
  return data as { atual: Faixa; anterior: Faixa };
}
