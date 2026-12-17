// Frete e contribuição por faixa de entrega, sobre pedidos históricos. Puro, em centavos inteiros.
import { paraCentavos } from "../promocoes/preco";
import { faixaPorDistancia, minimoDaFaixa, type FaixaEntrega } from "./faixas";

/** Uma linha de `entrega_analise` (pedido pago de entrega própria). Valores em reais; null = desconhecido. */
export interface PedidoEntregaBruto {
  id: string;
  cancelado: boolean;
  estorno: "pendente" | "feito" | null;
  de_km: number | null;
  ate_km: number | null;
  distancia_km: number | null;
  /** itens após promoções e com complementos, sem o frete */
  subtotal: number;
  frete: number;
  taxa_pagamento: number | null;
  custo_entrega: number | null;
  custo_itens: number | null;
}

export type CustoReferencia = { ate_km: number; custo: number };

type Faixa = { de: number; ate: number };

export interface PedidoCalculado {
  id: string;
  faixa: Faixa | null;
  origemFaixa: "venda" | "reagrupada" | null;
  subtotal: number;
  frete: number;
  taxa: number | null;
  custoEntrega: number | null;
  origemCusto: "real" | "estimado" | null;
  custoItens: number | null;
  /** null = falta o custo da entrega ou o dos itens */
  contribuicao: number | null;
  /** contribuição conta como estimada com custo de referência ou sem a taxa de pagamento */
  estimada: boolean;
}

function calcular(p: PedidoEntregaBruto, faixas: FaixaEntrega[], referencias: CustoReferencia[]): PedidoCalculado {
  let faixa: Faixa | null = null;
  let origemFaixa: PedidoCalculado["origemFaixa"] = null;
  if (p.ate_km != null) {
    faixa = { de: p.de_km ?? 0, ate: p.ate_km };
    origemFaixa = "venda";
  } else if (p.distancia_km != null) {
    const f = faixaPorDistancia(faixas, p.distancia_km);
    if (f) {
      faixa = { de: f.de_km, ate: f.ate_km };
      origemFaixa = "reagrupada";
    }
  }
  const ref = faixa ? referencias.find((r) => r.ate_km === faixa.ate) : undefined;
  const custoReais = p.custo_entrega ?? ref?.custo ?? null;
  const origemCusto = p.custo_entrega != null ? "real" : ref ? "estimado" : null;
  const c = (v: number | null) => (v == null ? null : paraCentavos(v));
  const custoEntrega = c(custoReais);
  const custoItens = c(p.custo_itens);
  const taxa = c(p.taxa_pagamento);
  const subtotal = paraCentavos(p.subtotal);
  const frete = paraCentavos(p.frete);
  return {
    id: p.id,
    faixa,
    origemFaixa,
    subtotal,
    frete,
    taxa,
    custoEntrega,
    origemCusto,
    custoItens,
    contribuicao: custoEntrega == null || custoItens == null ? null : subtotal + frete - custoItens - custoEntrega - (taxa ?? 0),
    estimada: origemCusto === "estimado" || taxa == null,
  };
}

const media = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);
const soma = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

export interface LinhaFaixa {
  chave: string;
  faixa: Faixa | null;
  /** a faixa existe na configuração de hoje */
  atual: boolean;
  pedidos: number;
  reagrupados: number;
  cancelados: number;
  estornosFeitos: number;
  estornosPendentes: number;
  freteMedio: number | null;
  custoMedio: number | null;
  subsidioMedio: number | null;
  excedenteMedio: number | null;
  comCusto: number;
  custosReais: number;
  custosEstimados: number;
  custoPendente: number;
  contribuicaoMedia: number | null;
  contribuicaoTotal: number | null;
  comContribuicao: number;
  semContribuicao: number;
  /** algum valor usado nas médias é estimado */
  estimado: boolean;
}

/** `incluirEstimados = false`: custo de referência e contribuição sem taxa ficam fora das médias. */
export function analisar(brutos: PedidoEntregaBruto[], faixas: FaixaEntrega[], referencias: CustoReferencia[], incluirEstimados: boolean): LinhaFaixa[] {
  const grupos = new Map<string, { faixa: Faixa | null; itens: { p: PedidoCalculado; b: PedidoEntregaBruto }[] }>();
  for (const f of faixas) {
    const de = faixaPorDistancia(faixas, f.ate_km)!.de_km;
    grupos.set(`${de}-${f.ate_km}`, { faixa: { de, ate: f.ate_km }, itens: [] });
  }
  for (const b of brutos) {
    const p = calcular(b, faixas, referencias);
    const chave = p.faixa ? `${p.faixa.de}-${p.faixa.ate}` : "sem";
    if (!grupos.has(chave)) grupos.set(chave, { faixa: p.faixa, itens: [] });
    grupos.get(chave)!.itens.push({ p, b });
  }
  return [...grupos.entries()]
    .sort(([, a], [, b]) => (a.faixa?.ate ?? Infinity) - (b.faixa?.ate ?? Infinity))
    .map(([chave, g]) => {
      const validos = g.itens.filter((x) => !x.b.cancelado).map((x) => x.p);
      const custo = validos.filter((p) => p.origemCusto === "real" || (incluirEstimados && p.origemCusto === "estimado"));
      const contrib = validos.filter((p) => p.contribuicao != null && (incluirEstimados || !p.estimada));
      return {
        chave,
        faixa: g.faixa,
        atual: !!g.faixa && faixas.some((f) => f.ate_km === g.faixa!.ate && faixaPorDistancia(faixas, f.ate_km)!.de_km === g.faixa!.de),
        pedidos: validos.length,
        reagrupados: validos.filter((p) => p.origemFaixa === "reagrupada").length,
        cancelados: g.itens.length - validos.length,
        estornosFeitos: g.itens.filter((x) => x.b.estorno === "feito").length,
        estornosPendentes: g.itens.filter((x) => x.b.estorno === "pendente").length,
        freteMedio: media(validos.map((p) => p.frete)),
        custoMedio: media(custo.map((p) => p.custoEntrega!)),
        subsidioMedio: media(custo.map((p) => Math.max(0, p.custoEntrega! - p.frete))),
        excedenteMedio: media(custo.map((p) => Math.max(0, p.frete - p.custoEntrega!))),
        comCusto: custo.length,
        custosReais: validos.filter((p) => p.origemCusto === "real").length,
        custosEstimados: validos.filter((p) => p.origemCusto === "estimado").length,
        custoPendente: validos.filter((p) => p.origemCusto === null).length,
        contribuicaoMedia: media(contrib.map((p) => p.contribuicao!)),
        contribuicaoTotal: contrib.length ? soma(contrib.map((p) => p.contribuicao!)) : null,
        comContribuicao: contrib.length,
        semContribuicao: validos.length - contrib.length,
        estimado: custo.some((p) => p.origemCusto === "estimado") || contrib.some((p) => p.estimada),
      };
    })
    .filter((l) => l.faixa || l.pedidos + l.cancelados > 0);
}

export interface Simulacao {
  /** pedidos não cancelados da faixa: a base da elegibilidade */
  pedidos: number;
  passam: number;
  abaixo: number;
  /** pedidos elegíveis com contribuição calculável: a amostra do cenário de frete */
  amostra: number;
  elegiveisSemDados: number;
  atualMedia: number | null;
  cenarioMedia: number | null;
  atualTotal: number | null;
  cenarioTotal: number | null;
  /** contribuição de hoje dos pedidos que ficariam abaixo do mínimo, fora da amostra */
  excluidosComDados: number;
  excluidosContribuicao: number | null;
  estimado: boolean;
}

/** Os mesmos carrinhos com outro frete e outro mínimo. A taxa de pagamento conhecida acompanha o total cobrado, na mesma proporção. */
export function simular(
  brutos: PedidoEntregaBruto[],
  faixas: FaixaEntrega[],
  referencias: CustoReferencia[],
  ate: number,
  novoFrete: number,
  novoMinimo: number,
  incluirEstimados: boolean,
): Simulacao {
  const freteC = paraCentavos(novoFrete);
  const minimoC = paraCentavos(novoMinimo);
  const daFaixa = brutos
    .filter((b) => !b.cancelado)
    .map((b) => calcular(b, faixas, referencias))
    .filter((p) => p.faixa?.ate === ate);
  // mesma comparação do checkout: itens (sem frete) < mínimo recusa
  const passam = daFaixa.filter((p) => p.subtotal >= minimoC);
  const fora = daFaixa.filter((p) => p.subtotal < minimoC);
  const usavel = (p: PedidoCalculado) => p.contribuicao != null && (incluirEstimados || !p.estimada);
  const amostra = passam.filter(usavel);
  const cenario = amostra.map((p) => {
    const antes = p.subtotal + p.frete;
    const depois = p.subtotal + freteC;
    const taxa = p.taxa == null ? 0 : antes > 0 ? Math.round((p.taxa * depois) / antes) : p.taxa;
    return p.subtotal + freteC - p.custoItens! - p.custoEntrega! - taxa;
  });
  const atual = amostra.map((p) => p.contribuicao!);
  const excluidos = fora.filter(usavel);
  return {
    pedidos: daFaixa.length,
    passam: passam.length,
    abaixo: fora.length,
    amostra: amostra.length,
    elegiveisSemDados: passam.length - amostra.length,
    atualMedia: media(atual),
    cenarioMedia: media(cenario),
    atualTotal: amostra.length ? soma(atual) : null,
    cenarioTotal: amostra.length ? soma(cenario) : null,
    excluidosComDados: excluidos.length,
    excluidosContribuicao: excluidos.length ? soma(excluidos.map((p) => p.contribuicao!)) : null,
    estimado: amostra.some((p) => p.estimada),
  };
}

/** Mínimo que vale hoje para a faixa que termina em `ate`. */
export function minimoVigente(faixas: FaixaEntrega[], ate: number, minimoGlobal: number): number {
  return minimoDaFaixa(faixas.find((f) => f.ate_km === ate) ?? null, minimoGlobal);
}

/** A taxa que o cliente viu na tela ainda é a vigente? Cliente sem o campo (versão antiga aberta) passa. */
export function taxaMudou(taxaVista: unknown, taxaVigente: number): boolean {
  if (typeof taxaVista !== "number" || !Number.isFinite(taxaVista)) return false;
  return paraCentavos(taxaVista) !== paraCentavos(taxaVigente);
}
