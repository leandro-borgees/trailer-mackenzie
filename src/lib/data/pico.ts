// Histórico pro "Antes do pico" do Dashboard (só servidor). Toda consulta filtra por loja_id:
// super admin e admin de duas lojas enxergam mais de uma pela RLS.
import { resolvedorItemExterno } from "@/lib/estoque/item-externo";
import { createClient } from "@/lib/supabase/server";
import { fusoDaLoja, normalizarHorario, type DiaHorario } from "@/lib/loja/horario";
import { minutoLocal, SEMANAS, type ProdutoPico } from "@/lib/estoque/pico";

export interface DadosPico {
  /** false = as tabelas de estoque não responderam */
  disponivel: boolean;
  fuso: string;
  horario: DiaHorario[] | null;
  /** minuto local de cada pedido pago da loja na janela */
  pedidos: number[];
  produtos: ProdutoPico[];
  /** há venda na janela de item de marketplace sem produto correspondente */
  semVinculo: boolean;
}

const STATUS_VENDA = ["recebido", "em_preparo", "finalizado", "retirado"];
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

export async function getDadosPico(lojaId: string): Promise<DadosPico> {
  try {
    const supabase = await createClient();
    const agora = new Date();
    const desde = new Date(agora.getTime() - (SEMANAS * 7 + 3) * 86_400_000).toISOString();

    const [config, estoques, produtos, reservas, movimentos, pedidos, itens] = await Promise.all([
      supabase.from("loja_config").select("horario_funcionamento, endereco_uf").eq("loja_id", lojaId).maybeSingle(),
      todas((a, b) => supabase.from("estoque_produtos").select("*").eq("loja_id", lojaId).eq("ativo", true).order("produto_id").range(a, b)),
      todas((a, b) => supabase.from("produtos").select("id, nome, criado_em, ativo, ifood_item_id").eq("loja_id", lojaId).order("id").range(a, b)),
      todas((a, b) =>
        supabase
          .from("estoque_reservas")
          .select("produto_id, quantidade, pedidos!inner(status)")
          .eq("loja_id", lojaId)
          .eq("pedidos.status", "aguardando_pagamento")
          .gt("expira_em", agora.toISOString())
          .order("pedido_id")
          .range(a, b),
      ),
      todas((a, b) =>
        supabase.from("estoque_movimentos").select("produto_id, saldo_depois, criado_em").eq("loja_id", lojaId).order("id").range(a, b),
      ),
      todas((a, b) =>
        supabase.from("pedidos").select("id, criado_em").eq("loja_id", lojaId).in("status", STATUS_VENDA).gte("criado_em", desde).order("id").range(a, b),
      ),
      todas((a, b) =>
        supabase
          .from("pedido_itens")
          .select("id, produto_id, origem_item_id, quantidade, pedidos!inner(loja_id, status, criado_em, integracao_id)")
          .eq("pedidos.loja_id", lojaId)
          .in("pedidos.status", STATUS_VENDA)
          .gte("pedidos.criado_em", desde)
          .order("id")
          .range(a, b),
      ),
    ]);
    if (config.error) throw new Error(config.error.message);

    const fuso = fusoDaLoja(config.data?.endereco_uf);
    const bruto = config.data?.horario_funcionamento;
    const horario = Array.isArray(bruto) && bruto.length > 0 ? normalizarHorario(bruto) : null;

    const produtoDoItem = await resolvedorItemExterno(supabase, lojaId, produtos);
    const vendas = new Map<string, [number, number][]>();
    let semVinculo = false;
    for (const i of itens) {
      const id = (i.produto_id as string | null) ?? produtoDoItem(i.origem_item_id as string | null, (i.pedidos as unknown as { integracao_id: string | null }).integracao_id);
      if (!id) {
        semVinculo = true;
        continue;
      }
      const lista = vendas.get(id) ?? [];
      lista.push([minutoLocal((i.pedidos as unknown as { criado_em: string }).criado_em, fuso), i.quantidade as number]);
      vendas.set(id, lista);
    }

    const saldos = new Map<string, [number, number][]>();
    for (const m of movimentos) {
      const lista = saldos.get(m.produto_id) ?? [];
      lista.push([minutoLocal(m.criado_em, fuso), m.saldo_depois]);
      saldos.set(m.produto_id, lista);
    }

    const reservado = new Map<string, number>();
    for (const r of reservas) reservado.set(r.produto_id, (reservado.get(r.produto_id) ?? 0) + r.quantidade);

    const porId = new Map(produtos.map((p) => [p.id as string, p]));
    return {
      disponivel: true,
      fuso,
      horario,
      semVinculo,
      pedidos: pedidos.map((p) => minutoLocal(p.criado_em, fuso)),
      produtos: estoques.flatMap((e) => {
        const p = porId.get(e.produto_id as string);
        if (!p?.ativo) return [];
        return [
          {
            id: p.id as string,
            nome: p.nome as string,
            saldo: e.saldo as number,
            reservado: reservado.get(p.id) ?? 0,
            minimo: (e.minimo as number | null) ?? null,
            criadoEm: minutoLocal(p.criado_em, fuso),
            controleDesde: minutoLocal(e.ativado_em, fuso),
            vendas: vendas.get(p.id) ?? [],
            saldos: saldos.get(p.id) ?? [],
          },
        ];
      }),
    };
  } catch (e) {
    console.error("pico: falha ao ler", e);
    return { disponivel: false, fuso: "America/Sao_Paulo", horario: null, pedidos: [], produtos: [], semVinculo: false };
  }
}
