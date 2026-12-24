import { modoDemo, vazia } from "@/lib/mock/demo/modo";
import type { Movimento } from "./calculo";

export type Sessao = { id: string; aberto_em: string; valor_inicial: number };
export type Fechamento = { id: string; fechado_em: string; valor_esperado: number; valor_contado: number };
export type Venda = { id: string; criado_em: string; nome: string; total: number; metodo: string; status: string; receber?: boolean };
export type ClienteFiado = { id: string; nome: string; celular: string | null; deve: number };
export type DadosCaixa = { sessao: Sessao | null; movimentos: Movimento[]; vendas: Venda[]; fechamentos: Fechamento[]; clientes: ClienteFiado[] };

/** null = as tabelas ainda não existem. */
export async function getCaixa(lojaId: string): Promise<DadosCaixa | null> {
  if (modoDemo) {
    return { sessao: null, movimentos: [], vendas: [], fechamentos: [], clientes: vazia(lojaId) ? [] : [{ id: "demo-1", nome: "João (cliente fictício)", celular: null, deve: 42.5 }] };
  }
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const aberto = await supabase.from("caixa_sessoes").select("id, aberto_em, valor_inicial").eq("loja_id", lojaId).is("fechado_em", null).maybeSingle();
  if (aberto.error) {
    console.error("caixa:", aberto.error.message);
    return null;
  }
  const sessao = aberto.data ? { ...aberto.data, valor_inicial: Number(aberto.data.valor_inicial) } : null;

  // o fiado soma o histórico inteiro: lê em páginas
  const fiado: { cliente_id: string; valor: number }[] = [];
  for (let i = 0; ; i += 1000) {
    const { data } = await supabase.from("fiado_lancamentos").select("cliente_id, valor").eq("loja_id", lojaId).order("id").range(i, i + 999);
    fiado.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  const deve = new Map<string, number>();
  for (const f of fiado) deve.set(f.cliente_id, (deve.get(f.cliente_id) ?? 0) + Math.round(Number(f.valor) * 100));

  const colunas = "id, criado_em, cliente_nome_externo, valor_total, pagamento_metodo, status, origem_dados";
  const [movimentos, vendas, aReceber, fechamentos, clientes] = await Promise.all([
    sessao ? supabase.from("caixa_movimentos").select("id, tipo, forma, valor, motivo, criado_em").eq("sessao_id", sessao.id).order("criado_em", { ascending: false }) : null,
    supabase.from("pedidos").select(colunas).eq("loja_id", lojaId).eq("origem", "balcao").order("criado_em", { ascending: false }).limit(20),
    // o que ainda falta receber aparece mesmo que não esteja entre as últimas vendas
    supabase.from("pedidos").select(colunas).eq("loja_id", lojaId).eq("origem", "balcao").neq("status", "cancelado").eq("origem_dados->>a_receber", "true").order("criado_em", { ascending: false }),
    supabase.from("caixa_sessoes").select("id, fechado_em, valor_esperado, valor_contado").eq("loja_id", lojaId).not("fechado_em", "is", null).order("fechado_em", { ascending: false }).limit(5),
    supabase.from("clientes_manuais").select("id, nome, celular").eq("loja_id", lojaId).order("nome"),
  ]);
  return {
    sessao,
    movimentos: ((movimentos?.data ?? []) as Movimento[]).map((m) => ({ ...m, valor: Number(m.valor) })),
    vendas: [...(aReceber.data ?? []), ...(vendas.data ?? []).filter((v) => !(aReceber.data ?? []).some((r) => r.id === v.id))].map((v) => ({
      id: v.id,
      criado_em: v.criado_em,
      nome: v.cliente_nome_externo ?? "Balcão",
      total: Number(v.valor_total),
      metodo: v.pagamento_metodo ?? "",
      status: v.status,
      receber: !!(v.origem_dados as { a_receber?: boolean } | null)?.a_receber,
    })),
    fechamentos: (fechamentos.data ?? []).map((f) => ({ id: f.id, fechado_em: f.fechado_em, valor_esperado: Number(f.valor_esperado), valor_contado: Number(f.valor_contado) })),
    clientes: (clientes.data ?? []).map((cl) => ({ ...cl, deve: (deve.get(cl.id) ?? 0) / 100 })),
  };
}
