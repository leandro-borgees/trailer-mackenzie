import { modoDemo, vazia } from "@/lib/mock/demo/modo";
import type { PedidoRelatorio } from "@/lib/relatorios";
import { addDias, dataSP, inicioDoDiaSPemUTC } from "@/lib/fuso";

const STATUS_PAGOS = ["recebido", "em_preparo", "finalizado", "retirado"];
export const DIAS_RELATORIO = 90;
const PAGINA = 1000; // limite de linhas por consulta do PostgREST

interface LinhaPedido {
  id: string;
  valor_total: number | string;
  criado_em: string;
  origem: "proprio" | "ifood" | "99food" | "keeta" | "balcao";
  pagamento_metodo: "pix" | "debito" | "credito" | "dinheiro" | "fiado" | "misto" | import("@/lib/pagamento/na-entrega").FormaNaEntrega | null;
  cliente_id: string | null;
  integracao_id: string | null;
  tipo_entrega: string | null;
  taxa_entrega: number | string | null;
  cupom_desconto: number | string | null;
  endereco_entrega: { bairro?: string | null } | null;
  pedido_itens: { id: string; opcoes: { nome: string; quantidade?: number }[] | null; produto_id: string | null; tamanho_nome: string | null; nome_produto_no_momento: string; quantidade: number; preco_no_momento: number | string; preco_original: number | string | null }[] | null;
}

/** Pedidos pagos dos últimos 90 dias (com itens), pro filtro de período ser feito na tela. */
export async function getPedidosParaRelatorio(lojaId: string): Promise<PedidoRelatorio[]> {
  if (modoDemo) return vazia(lojaId) ? [] : (await import("@/lib/mock/demo/gestao")).demoRelatorio();
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const inicio = addDias(inicioDoDiaSPemUTC(dataSP(new Date())), -(DIAS_RELATORIO - 1));

  const linhas: LinhaPedido[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await supabase
      .from("pedidos")
      .select(
        "id, valor_total, criado_em, origem, pagamento_metodo, cliente_id, integracao_id, tipo_entrega, taxa_entrega, cupom_desconto, endereco_entrega, pedido_itens(id, opcoes, produto_id, tamanho_nome, nome_produto_no_momento, quantidade, preco_no_momento, preco_original)",
      )
      .eq("loja_id", lojaId)
      .in("status", STATUS_PAGOS)
      .eq("recebimento_pendente", false)
      .gte("criado_em", inicio.toISOString())
      .order("criado_em", { ascending: false })
      .range(de, de + PAGINA - 1);
    if (error) throw error;
    const lote = (data ?? []) as unknown as LinhaPedido[];
    linhas.push(...lote);
    if (lote.length < PAGINA) break;
  }

  return linhas.map((p) => ({
    id: p.id,
    valor_total: Number(p.valor_total),
    criado_em: p.criado_em,
    origem: p.origem,
    pagamento_metodo: p.pagamento_metodo,
    cliente_id: p.cliente_id,
    integracao_id: p.integracao_id,
    tipo_entrega: p.tipo_entrega,
    taxa_entrega: Number(p.taxa_entrega ?? 0),
    cupom_desconto: Number(p.cupom_desconto ?? 0),
    bairro: p.endereco_entrega?.bairro ?? null,
    itens: (p.pedido_itens ?? []).map((i) => ({
      id: i.id,
      opcoes: (i.opcoes ?? []).flatMap((o) => Array<string>(o.quantidade ?? 1).fill(o.nome)),
      nome: i.nome_produto_no_momento,
      produto_id: i.produto_id,
      tamanho: i.tamanho_nome,
      quantidade: i.quantidade,
      preco: Number(i.preco_no_momento),
      preco_original: i.preco_original === null ? undefined : Number(i.preco_original),
    })),
  }));
}
