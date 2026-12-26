// Leitura do estoque pro painel (só servidor). A RLS deixa ler só o admin da loja; toda consulta
// ainda filtra por loja_id, porque super admin e admin de duas lojas enxergam mais de uma.
import { resolvedorItemExterno } from "@/lib/estoque/item-externo";
import { createClient } from "@/lib/supabase/server";
import { codigoDoVinculo } from "@/lib/pedidos/codigo";
import { fusoDaLoja, normalizarHorario } from "@/lib/loja/horario";
import { prever, somarDias, JANELA_DIAS } from "@/lib/estoque/previsao";
import type { DadosEstoque, TipoMovimento } from "@/lib/estoque/tipos";

const STATUS_VENDA = ["recebido", "em_preparo", "finalizado", "retirado"];
const PAGINA = 1000;
const vazio: DadosEstoque = { disponivel: false, produtos: [], movimentos: [], cancelamentos: [], pagamentosSemEstoque: [], estornosPendentes: [], semVinculo: [] };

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

export async function getDadosEstoque(lojaId: string): Promise<DadosEstoque> {
  try {
    const supabase = await createClient();
    const agora = new Date();
    const desde = new Date(agora.getTime() - (JANELA_DIAS + 2) * 86_400_000).toISOString();

    const [produtos, estoques, reservas, movsJanela, recentes, itens, config, cancelados, pendencias, pagos, estornos] = await Promise.all([
      todas((a, b) =>
        supabase
          .from("produtos")
          .select("id, nome, categoria, criado_em, ativo, rascunho, ifood_item_id, produto_tamanhos(id)")
          .eq("loja_id", lojaId)
          .order("id")
          .range(a, b),
      ),
      todas((a, b) => supabase.from("estoque_produtos").select("*").eq("loja_id", lojaId).order("produto_id").range(a, b)),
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
      // histórico inteiro dos saldos: é dele que sai "em que dias o produto estava zerado"
      todas((a, b) =>
        supabase.from("estoque_movimentos").select("produto_id, saldo_depois, criado_em").eq("loja_id", lojaId).order("id").range(a, b),
      ),
      supabase.from("estoque_movimentos").select("*, pedidos(numero, origem, origem_codigo)").eq("loja_id", lojaId).order("id", { ascending: false }).limit(200),
      todas((a, b) =>
        supabase
          .from("pedido_itens")
          .select("id, produto_id, origem_item_id, nome_produto_no_momento, quantidade, pedidos!inner(loja_id, status, criado_em, integracao_id)")
          .eq("pedidos.loja_id", lojaId)
          .in("pedidos.status", STATUS_VENDA)
          .gte("pedidos.criado_em", desde)
          .order("id")
          .range(a, b),
      ),
      supabase.from("loja_config").select("horario_funcionamento, endereco_uf").eq("loja_id", lojaId).maybeSingle(),
      todas((a, b) =>
        supabase
          .from("estoque_movimentos")
          .select("id, produto_id, delta, pedido_id, criado_em, pedidos!inner(status)")
          .eq("loja_id", lojaId)
          .in("tipo", ["venda", "regularizacao"])
          .eq("pedidos.status", "cancelado")
          .order("id")
          .range(a, b),
      ),
      todas((a, b) =>
        supabase.from("estoque_sem_vinculo").select("id, nome, quantidade").eq("loja_id", lojaId).is("resolvido_em", null).order("id").range(a, b),
      ),
      todas((a, b) =>
        supabase
          .from("pedidos")
          .select("id, valor_total, numero, origem, origem_codigo, estoque_pendente_em, pedido_itens(nome_produto_no_momento, quantidade)")
          .eq("loja_id", lojaId)
          .eq("status", "aguardando_pagamento")
          .not("estoque_pendente_em", "is", null)
          .order("estoque_pendente_em")
          .range(a, b),
      ),
      todas((a, b) =>
        supabase
          .from("pedidos")
          .select("id, valor_total, numero, origem, origem_codigo, estorno_pendente_em, pedido_itens(nome_produto_no_momento, quantidade)")
          .eq("loja_id", lojaId)
          .not("estorno_pendente_em", "is", null)
          .is("estorno_feito_em", null)
          .order("estorno_pendente_em")
          .range(a, b),
      ),
    ]);
    if (recentes.error) throw new Error(recentes.error.message);
    if (config.error) throw new Error(config.error.message);

    const fuso = fusoDaLoja(config.data?.endereco_uf);
    const formato = new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" });
    const diaLocal = (iso: string | Date) => formato.format(new Date(iso));
    const hoje = diaLocal(agora);
    const horario = config.data?.horario_funcionamento;
    const diasAbertos = Array.isArray(horario) && horario.length > 0 ? normalizarHorario(horario).map((d) => d.ativo) : null;

    const nomePorId = new Map(produtos.map((p) => [p.id, p.nome as string]));
    const produtoDoItem = await resolvedorItemExterno(supabase, lojaId, produtos);

    const vendas = new Map<string, Record<string, number>>();
    let canalSemVinculo = false;
    for (const i of itens) {
      const pedido = i.pedidos as unknown as { criado_em: string; integracao_id: string | null };
      const produtoId = (i.produto_id as string | null) ?? produtoDoItem(i.origem_item_id as string | null, pedido.integracao_id);
      if (!produtoId) {
        // item de pedido de fora sem produto correspondente (os do site sempre têm produto_id)
        canalSemVinculo = true;
        continue;
      }
      const porDia = vendas.get(produtoId) ?? {};
      const dia = diaLocal(pedido.criado_em);
      porDia[dia] = (porDia[dia] ?? 0) + i.quantidade;
      vendas.set(produtoId, porDia);
    }

    const reservado = new Map<string, number>();
    for (const r of reservas) reservado.set(r.produto_id, (reservado.get(r.produto_id) ?? 0) + r.quantidade);

    const movsPorProduto = new Map<string, { dia: string; saldo: number }[]>();
    for (const m of movsJanela) {
      const lista = movsPorProduto.get(m.produto_id) ?? [];
      lista.push({ dia: diaLocal(m.criado_em), saldo: m.saldo_depois });
      movsPorProduto.set(m.produto_id, lista);
    }
    const diasSemSaldo = (produtoId: string) => {
      const movs = movsPorProduto.get(produtoId) ?? [];
      const dias: string[] = [];
      for (let dia = somarDias(hoje, -JANELA_DIAS); dia < hoje; dia = somarDias(dia, 1)) {
        let inicio: number | null = null;
        let maior = -Infinity;
        for (const m of movs) {
          if (m.dia < dia) inicio = m.saldo;
          else if (m.dia === dia) maior = Math.max(maior, m.saldo);
        }
        if (inicio !== null && Math.max(inicio, maior) <= 0) dias.push(dia);
      }
      return dias;
    };

    const estoquePorId = new Map(estoques.map((e) => [e.produto_id as string, e]));
    const resolvidos = new Set<string>();
    if (cancelados.length > 0) {
      const res = await todas((a, b) =>
        supabase
          .from("estoque_movimentos")
          .select("id, pedido_id, produto_id")
          .eq("loja_id", lojaId)
          .in("tipo", ["retorno", "perda_cancelamento"])
          .order("id")
          .range(a, b),
      );
      for (const r of res) resolvidos.add(`${r.pedido_id}|${r.produto_id}`);
    }

    return {
      disponivel: true,
      semVinculo: pendencias.map((s) => ({ id: s.id as number, nome: s.nome as string, quantidade: s.quantidade as number })),
      estornosPendentes: estornos.map((p) => ({
        pedidoId: p.id as string,
        valor: Number(p.valor_total),
        desde: p.estorno_pendente_em as string,
        codigo: codigoDoVinculo(p.id as string, p),
        itens: ((p.pedido_itens ?? []) as { nome_produto_no_momento: string; quantidade: number }[])
          .map((i) => `${i.quantidade}× ${i.nome_produto_no_momento}`)
          .join(", "),
      })),
      pagamentosSemEstoque: pagos.map((p) => ({
        pedidoId: p.id as string,
        valor: Number(p.valor_total),
        desde: p.estoque_pendente_em as string,
        codigo: codigoDoVinculo(p.id as string, p),
        itens: ((p.pedido_itens ?? []) as { nome_produto_no_momento: string; quantidade: number }[])
          .map((i) => `${i.quantidade}× ${i.nome_produto_no_momento}`)
          .join(", "),
      })),
      // venda e regularização do mesmo produto no mesmo pedido viram uma linha só
      cancelamentos: [...cancelados.reduce((m, c) => {
        const k = `${c.pedido_id}|${c.produto_id}`;
        m.set(k, { ...c, delta: c.delta + (m.get(k)?.delta ?? 0) });
        return m;
      }, new Map<string, (typeof cancelados)[number]>()).values()]
        .filter((c) => !resolvidos.has(`${c.pedido_id}|${c.produto_id}`))
        .map((c) => ({
          pedidoId: c.pedido_id as string,
          produtoId: c.produto_id as string,
          produto: nomePorId.get(c.produto_id) ?? "Produto",
          quantidade: -c.delta,
          criadoEm: c.criado_em as string,
        })),
      movimentos: (recentes.data ?? []).map((m) => ({
        id: m.id,
        produtoId: m.produto_id,
        produto: nomePorId.get(m.produto_id) ?? "Produto",
        tipo: m.tipo as TipoMovimento,
        delta: m.delta,
        saldoDepois: m.saldo_depois,
        motivo: m.motivo,
        pedidoId: m.pedido_id,
        codigo: m.pedido_id ? codigoDoVinculo(m.pedido_id, m.pedidos) : null,
        porUsuario: !!m.usuario_id,
        criadoEm: m.criado_em,
      })),
      produtos: produtos
        .filter((p) => p.ativo || p.rascunho)
        .map((p) => {
          const e = estoquePorId.get(p.id);
          const saldo = e?.saldo ?? 0;
          const preso = reservado.get(p.id) ?? 0;
          const minimo = e?.minimo ?? null;
          const prazoDias = e?.prazo_dias ?? null;
          return {
            produtoId: p.id as string,
            nome: p.nome as string,
            categoria: p.categoria as string | null,
            temTamanhos: (p.produto_tamanhos ?? []).length > 0,
            ativo: !!e?.ativo,
            saldo,
            reservado: preso,
            minimo,
            prazoDias,
            previsao: prever({
              saldo,
              reservado: preso,
              minimo,
              prazoDias,
              vendasPorDia: vendas.get(p.id) ?? {},
              diasSemSaldo: diasSemSaldo(p.id),
              diasAbertos,
              // o dia do cadastro está incompleto: os dados começam no seguinte
              inicioDados: somarDias(diaLocal(p.criado_em), 1),
              hoje,
              canalSemVinculo,
            }),
          };
        }),
    };
  } catch (e) {
    console.error("estoque: falha ao ler", e);
    return vazio;
  }
}
