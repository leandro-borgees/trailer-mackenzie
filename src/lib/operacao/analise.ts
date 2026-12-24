// Desempenho por período, segmentos de clientes, reposição e resultado. Puro: sem banco.
import type { PedidoRelatorio } from "@/lib/relatorios";
import { dataSP, inicioDoDiaSPemUTC, addDias } from "@/lib/fuso";

export interface Janela {
  de: number;
  ate: number;
  antesDe: number;
  antesAte: number;
}

/** Janela pedida e a anterior equivalente. Período em andamento compara só até a mesma hora. */
export function janela(periodo: string, agora: Date, de?: string, ate?: string): Janela & { rotulo: string; periodo: string } {
  const hoje = inicioDoDiaSPemUTC(dataSP(agora));
  const DATA = /^\d{4}-\d{2}-\d{2}$/;
  let ini: Date;
  let fim: Date;
  let rotulo: string;
  if (periodo === "custom" && de && ate && DATA.test(de) && DATA.test(ate) && de <= ate) {
    ini = inicioDoDiaSPemUTC(de);
    fim = new Date(Math.min(addDias(inicioDoDiaSPemUTC(ate), 1).getTime(), agora.getTime()));
    rotulo = `${de.split("-").reverse().join("/")} a ${ate.split("-").reverse().join("/")}`;
  } else if (periodo === "ontem") {
    ini = addDias(hoje, -1);
    fim = hoje;
    rotulo = "Ontem";
  } else {
    const dias = periodo === "7" ? 7 : periodo === "30" ? 30 : 1;
    periodo = dias === 1 ? "hoje" : String(dias);
    ini = addDias(hoje, -(dias - 1));
    fim = agora;
    rotulo = dias === 1 ? "Hoje" : `Últimos ${dias} dias`;
  }
  const passo = Math.max(1, Math.ceil((fim.getTime() - ini.getTime()) / 86_400_000)) * 86_400_000;
  return { periodo, rotulo, de: ini.getTime(), ate: fim.getTime(), antesDe: ini.getTime() - passo, antesAte: fim.getTime() - passo };
}

/** Variação contra o período anterior; sem base de comparação devolve null (nunca "infinito"). */
export function variacao(atual: number, antes: number): number | null {
  return antes > 0 ? (atual - antes) / antes : null;
}

export function resumo(pedidos: PedidoRelatorio[]) {
  const faturamento = pedidos.reduce((s, p) => s + p.valor_total, 0);
  return { pedidos: pedidos.length, faturamento, ticket: pedidos.length ? faturamento / pedidos.length : 0 };
}

export function agrupar(pedidos: PedidoRelatorio[], chave: (p: PedidoRelatorio) => string) {
  const m = new Map<string, { nome: string; pedidos: number; total: number }>();
  for (const p of pedidos) {
    const nome = chave(p);
    const g = m.get(nome) ?? { nome, pedidos: 0, total: 0 };
    g.pedidos++;
    g.total += p.valor_total;
    m.set(nome, g);
  }
  return [...m.values()];
}

export interface ClienteBase {
  id: string;
  nome: string;
  celular: string | null;
  origem: string;
  pedidos: number;
  total: number;
  primeiro: string;
  ultimo: string;
}

export const SEGMENTOS = {
  novos: { rotulo: "Novos", criterio: "primeiro pedido nos últimos 30 dias, só um pedido" },
  recorrentes: { rotulo: "Recorrentes", criterio: "2 pedidos ou mais, o último há menos de 45 dias" },
  esfriando: { rotulo: "Para reativar", criterio: "2 pedidos ou mais e sem pedir há 45 dias ou mais" },
  unicos: { rotulo: "Uma vez só", criterio: "um único pedido, há mais de 30 dias" },
} as const;
export type Segmento = keyof typeof SEGMENTOS;

export function segmento(c: ClienteBase, agora: Date): Segmento {
  const dias = (iso: string) => (agora.getTime() - Date.parse(iso)) / 86_400_000;
  if (c.pedidos >= 2) return dias(c.ultimo) >= 45 ? "esfriando" : "recorrentes";
  return dias(c.primeiro) <= 30 ? "novos" : "unicos";
}

/** Cobre o prazo do fornecedor mais uma semana de folga, além do mínimo. */
export const FOLGA_DIAS = 7;
export function sugestaoDeCompra(consumo15: number, saldo: number, minimo: number | null, prazoDias: number | null) {
  const porDia = consumo15 / 15;
  const alvo = (minimo ?? 0) + porDia * ((prazoDias ?? 0) + FOLGA_DIAS);
  return { porDia, quantidade: Math.max(0, alvo - saldo), diasRestantes: porDia > 0 ? Math.max(0, saldo) / porDia : null };
}

export interface Lancamento {
  id: string;
  tipo: "despesa" | "receita";
  categoria: string;
  descricao: string;
  valor: number;
  vencimento: string;
  pago_em: string | null;
  cancelado_em: string | null;
  compra_id: string | null;
}

export const CATEGORIA_INSUMOS = "Insumos e mercadorias";

export function situacaoDoLancamento(l: Lancamento, hoje: string) {
  if (l.cancelado_em) return "cancelado" as const;
  if (l.pago_em) return "pago" as const;
  return l.vencimento < hoje ? ("vencido" as const) : ("aberto" as const);
}

/** Despesas por competência (vencimento), sem as compras de insumo: elas entram como CMV. */
export function despesasPorCategoria(lancamentos: Lancamento[], mes: string) {
  const m = new Map<string, number>();
  for (const l of lancamentos) {
    if (l.cancelado_em || l.tipo !== "despesa" || l.categoria === CATEGORIA_INSUMOS || !l.vencimento.startsWith(mes)) continue;
    m.set(l.categoria, (m.get(l.categoria) ?? 0) + l.valor);
  }
  return [...m].map(([categoria, valor]) => ({ categoria, valor })).sort((a, b) => b.valor - a.valor);
}

/**
 * Margem sobre os itens menos o que se conhece de taxas e de entrega (custo real menos frete cobrado), rateados pela
 * receita do item no pedido. Só entra na conta o que tem custo; o resto vira "sem custo", nunca custo zero.
 */
export function margemPor(pedidos: PedidoRelatorio[], chave: (p: PedidoRelatorio, i: PedidoRelatorio["itens"][number]) => string) {
  const m = new Map<string, { nome: string; receita: number; receitaComCusto: number; custo: number; taxas: number; entrega: number; semTaxa: Set<string> }>();
  for (const p of pedidos) {
    const totalItens = p.itens.reduce((s, i) => s + i.quantidade * i.preco, 0);
    const entrega = p.custo_entrega === undefined ? 0 : p.custo_entrega - (p.taxa_entrega ?? 0);
    for (const i of p.itens) {
      const nome = chave(p, i);
      const g = m.get(nome) ?? { nome, receita: 0, receitaComCusto: 0, custo: 0, taxas: 0, entrega: 0, semTaxa: new Set<string>() };
      const receita = i.quantidade * i.preco;
      g.receita += receita;
      if (i.custo !== undefined) {
        const parte = totalItens ? receita / totalItens : 0;
        g.receitaComCusto += receita;
        g.custo += i.quantidade * i.custo;
        g.entrega += entrega * parte;
        if (p.taxa == null) g.semTaxa.add(p.id);
        else g.taxas += p.taxa * parte;
      }
      m.set(nome, g);
    }
  }
  return [...m.values()]
    .map((g) => ({ ...g, semTaxa: g.semTaxa.size, margem: g.receitaComCusto ? g.receitaComCusto - g.custo - g.taxas - g.entrega : null, cobertura: g.receita ? g.receitaComCusto / g.receita : 0 }))
    .sort((a, b) => b.receita - a.receita);
}

/** Quem encerrou o pedido cancelado. Pedido do site só a loja cancela; no marketplace vale o que o canal informou. */
export function quemCancelou(p: { origem?: string | null; origem_dados?: { cancelamento?: { origem?: string | null } | null } | null }): "loja" | "outros" {
  const informado = p.origem_dados?.cancelamento?.origem;
  if (informado) return /restaurant|merchant|loja/i.test(informado) ? "loja" : "outros";
  return !p.origem || p.origem === "proprio" ? "loja" : "outros";
}

/** Intervalo médio, em dias, entre o primeiro e o último pedido de quem voltou. */
export function intervaloMedioDias(clientes: ClienteBase[]): number | null {
  const v = clientes.filter((c) => c.pedidos >= 2).map((c) => (Date.parse(c.ultimo) - Date.parse(c.primeiro)) / 86_400_000 / (c.pedidos - 1));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

/** Grupos pelo mês do primeiro pedido (os 6 mais recentes): quantos entraram e quantos voltaram. */
export function coortes(clientes: ClienteBase[]) {
  const m = new Map<string, { mes: string; clientes: number; voltaram: number; total: number }>();
  for (const c of clientes) {
    const mes = dataSP(new Date(c.primeiro)).slice(0, 7);
    const g = m.get(mes) ?? { mes, clientes: 0, voltaram: 0, total: 0 };
    g.clientes++;
    g.total += c.total;
    if (c.pedidos >= 2) g.voltaram++;
    m.set(mes, g);
  }
  return [...m.values()].sort((a, b) => b.mes.localeCompare(a.mes)).slice(0, 6);
}

export interface MovimentoConsumo {
  item: string;
  tipo: string;
  delta: number;
  pedidoId: string | null;
}

/** Consumo e perdas por item. Venda cancelada que voltou ao estoque ("retorno") não é consumo. */
export function somarConsumo(movimentos: MovimentoConsumo[]) {
  const voltou = new Set(movimentos.filter((m) => m.tipo === "retorno").map((m) => `${m.pedidoId}|${m.item}`));
  const porItem = new Map<string, number>();
  const perdas = new Map<string, number>();
  for (const m of movimentos) {
    if (m.tipo === "retorno" || (m.tipo === "venda" && voltou.has(`${m.pedidoId}|${m.item}`))) continue;
    const alvo = m.tipo === "venda" ? porItem : perdas;
    alvo.set(m.item, (alvo.get(m.item) ?? 0) + Math.abs(m.delta));
  }
  return { porItem, perdas };
}
