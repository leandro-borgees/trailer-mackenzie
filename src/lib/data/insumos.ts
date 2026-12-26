// Leitura de ingredientes e fichas técnicas pro painel (só servidor). Toda consulta filtra por loja_id:
// a RLS sozinha deixaria super admin e admin de duas lojas misturarem dados.
import { createClient } from "@/lib/supabase/server";
import type { UnidadeBase } from "@/lib/insumos/calculo";
import { codigoDoVinculo } from "@/lib/pedidos/codigo";
import { insumosVazio, type DadosInsumos } from "@/lib/insumos/tipos";

const PAGINA = 1000;
type Pagina<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

async function todas<T>(consulta: (de: number, ate: number) => Pagina<T>): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await consulta(de, de + PAGINA - 1);
    if (error) throw new Error(error.message);
    linhas.push(...(data ?? []));
    if ((data ?? []).length < PAGINA) return linhas;
  }
}

export async function getDadosInsumos(lojaId: string): Promise<DadosInsumos> {
  try {
    const supabase = await createClient();
    const agora = new Date().toISOString();
    const [ingredientes, reservas, linhas, modos, prontos, produtos, movs] = await Promise.all([
      todas((a, b) => supabase.from("ingredientes").select("id, nome, base, saldo, minimo, custo").eq("loja_id", lojaId).eq("ativo", true).order("id").range(a, b)),
      todas((a, b) =>
        supabase
          .from("pedido_item_insumos")
          .select("ingrediente_id, quantidade, pedidos!inner(status, estoque_pendente_em)")
          .eq("loja_id", lojaId)
          .eq("pedidos.status", "aguardando_pagamento")
          .is("pedidos.estoque_pendente_em", null)
          .gt("expira_em", agora)
          .order("pedido_item_id")
          .order("ingrediente_id")
          .range(a, b),
      ),
      todas((a, b) => supabase.from("ficha_linhas").select("produto_id, tamanho_id, opcao_id, ingrediente_id, quantidade").eq("loja_id", lojaId).order("id").range(a, b)),
      todas((a, b) => supabase.from("produto_ficha").select("produto_id").eq("loja_id", lojaId).eq("ativa", true).order("produto_id").range(a, b)),
      todas((a, b) => supabase.from("estoque_produtos").select("produto_id, saldo").eq("loja_id", lojaId).eq("ativo", true).order("produto_id").range(a, b)),
      todas((a, b) =>
        supabase
          .from("produtos")
          .select("id, nome, disponivel_hoje, receita_rende, produto_tamanhos(id, nome, ordem), produto_grupos(produto_opcoes(id, nome, ordem))")
          .eq("loja_id", lojaId)
          .or("ativo.eq.true,rascunho.eq.true")
          .order("id")
          .range(a, b),
      ),
      todas((a, b) =>
        supabase
          .from("ingrediente_movimentos")
          .select("id, pedido_id, ingrediente_id, tipo, pedidos!inner(status, criado_em, numero, origem, origem_codigo, pedido_itens(nome_produto_no_momento, quantidade))")
          .eq("loja_id", lojaId)
          .in("tipo", ["venda", "regularizacao", "retorno", "perda_cancelamento"])
          .eq("pedidos.status", "cancelado")
          .order("id")
          .range(a, b),
      ),
    ]);

    const reservado = new Map<string, number>();
    for (const r of reservas) reservado.set(r.ingrediente_id, (reservado.get(r.ingrediente_id) ?? 0) + Number(r.quantidade));

    const ativos = new Set(modos.map((m) => m.produto_id as string));
    const unidades = new Map(prontos.map((p) => [p.produto_id as string, p.saldo as number]));

    const resolvidos = new Set(movs.filter((m) => m.tipo !== "venda" && m.tipo !== "regularizacao").map((m) => `${m.pedido_id}|${m.ingrediente_id}`));
    const cancelamentos = new Map<string, DadosInsumos["cancelamentos"][number]>();
    for (const m of movs) {
      if ((m.tipo !== "venda" && m.tipo !== "regularizacao") || resolvidos.has(`${m.pedido_id}|${m.ingrediente_id}`)) continue;
      const p = m.pedidos as unknown as { criado_em: string; pedido_itens: { nome_produto_no_momento: string; quantidade: number }[] };
      cancelamentos.set(m.pedido_id as string, {
        pedidoId: m.pedido_id as string,
        codigo: codigoDoVinculo(m.pedido_id as string, p),
        criadoEm: p.criado_em,
        itens: (p.pedido_itens ?? []).map((i) => `${i.quantidade}× ${i.nome_produto_no_momento}`).join(", "),
      });
    }

    type Ordenado = { id: string; nome: string; ordem: number };
    return {
      disponivel: true,
      lojaId,
      cancelamentos: [...cancelamentos.values()],
      ingredientes: ingredientes
        .map((i) => ({
          id: i.id as string,
          nome: i.nome as string,
          base: i.base as UnidadeBase,
          saldo: Number(i.saldo),
          reservado: reservado.get(i.id) ?? 0,
          minimo: i.minimo === null ? null : Number(i.minimo),
          custo: i.custo === null ? null : Number(i.custo),
        }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
      produtos: produtos
        .map((p) => {
          const id = p.id as string;
          const grupos = (p.produto_grupos ?? []) as { produto_opcoes: Ordenado[] | null }[];
          return {
            id,
            nome: p.nome as string,
            pausado: !p.disponivel_hoje,
            rende: (p.receita_rende as number | null) ?? null,
            modo: ativos.has(id) ? ("ficha" as const) : unidades.has(id) ? ("pronto" as const) : ("sem" as const),
            unidadesProntas: unidades.get(id) ?? null,
            tamanhos: [...((p.produto_tamanhos ?? []) as Ordenado[])].sort((a, b) => a.ordem - b.ordem).map(({ id, nome }) => ({ id, nome })),
            opcoes: grupos.flatMap((g) => [...(g.produto_opcoes ?? [])].sort((a, b) => a.ordem - b.ordem).map(({ id, nome }) => ({ id, nome }))),
            linhas: linhas
              .filter((l) => l.produto_id === id)
              .map((l) => ({
                ingredienteId: l.ingrediente_id as string,
                tamanhoId: l.tamanho_id as string | null,
                opcaoId: l.opcao_id as string | null,
                quantidade: Number(l.quantidade),
              })),
          };
        })
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    };
  } catch (e) {
    console.error("ingredientes: falha ao ler", e);
    return insumosVazio;
  }
}
