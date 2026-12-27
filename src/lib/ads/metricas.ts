// Contas das métricas dos anúncios: junta o que a Meta informa por dia com os pedidos que vieram de cada anúncio. Puro.
import { pedidoVale } from "./atribuicao";

export interface Totais {
  gasto: number;
  exibicoes: number;
  cliques: number;
  pedidos: number;
  vendas: number;
}
export type Ponto = Totais & { dia: string };
export interface Metricas {
  serie: Ponto[];
  porAnuncio: Record<string, Totais>;
  total: Totais;
}
export interface LinhaMeta {
  anuncio: string;
  dia: string;
  spend?: string;
  impressions?: string;
  inline_link_clicks?: string;
}
export interface PedidoAnuncio {
  anuncio: string;
  dia: string;
  status: string;
  valor_total: number | string;
  recebimento_pendente?: boolean;
}

const zero = (): Totais => ({ gasto: 0, exibicoes: 0, cliques: 0, pedidos: 0, vendas: 0 });
const centavos = (v: number | string | undefined) => Math.round(Number(v ?? 0) * 100);
// dinheiro é somado em centavos e só vira reais no fim
const emReais = <T extends Totais>(t: T): T => ({ ...t, gasto: t.gasto / 100, vendas: t.vendas / 100 });

export function montarMetricas({ dias, anuncios, meta, pedidos }: { dias: string[]; anuncios: string[]; meta: LinhaMeta[]; pedidos: PedidoAnuncio[] }): Metricas {
  const serie = dias.map((dia) => ({ dia, ...zero() }));
  const porAnuncio = Object.fromEntries(anuncios.map((id) => [id, zero()]));
  const total = zero();
  const doDia = new Map(serie.map((p) => [p.dia, p]));

  function somar(anuncio: string, dia: string, parte: Partial<Totais>) {
    const ponto = doDia.get(dia);
    const linha = porAnuncio[anuncio];
    if (!ponto || !linha) return;
    for (const alvo of [ponto, linha, total]) for (const [chave, v] of Object.entries(parte)) alvo[chave as keyof Totais] += v;
  }

  for (const m of meta) somar(m.anuncio, m.dia, { gasto: centavos(m.spend), exibicoes: Number(m.impressions ?? 0), cliques: Number(m.inline_link_clicks ?? 0) });
  for (const p of pedidos) if (pedidoVale(p)) somar(p.anuncio, p.dia, { pedidos: 1, vendas: centavos(p.valor_total) });

  return { serie: serie.map(emReais), porAnuncio: Object.fromEntries(Object.entries(porAnuncio).map(([id, t]) => [id, emReais(t)])), total: emReais(total) };
}

const razao = (a: number, b: number) => (b > 0 ? a / b : null);

export const indices = (t: Totais) => ({
  ctr: razao(t.cliques, t.exibicoes),
  cpc: razao(t.gasto, t.cliques),
  porPedido: t.gasto > 0 ? razao(t.gasto, t.pedidos) : null,
  // quanto vendeu para cada R$ 1 gasto
  retorno: razao(t.vendas, t.gasto),
});
