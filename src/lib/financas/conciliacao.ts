// Conciliação de repasses: puro, em centavos. Nada aqui chuta: sem dado suficiente o resultado é "dados_insuficientes".
//
// Um repasse = lançamentos do mesmo (origem, chave "repasse"). Esperado vem de uma destas fontes, nesta ordem:
//   1. linhas "previsto" do próprio extrato;
//   2. pedidos vinculados, SÓ se todos têm taxa conhecida (taxa 0 informada vale; taxa ausente não vira zero).
// Confirmado = repasse + taxa + estorno + ajuste (com sinal) que chegaram no extrato. Aprovação de pagamento
// NÃO é repasse: pedido sem lançamento de repasse nunca entra em "confirmado". Anotação de revisão também não.
import type { OrigemExtrato, TipoLancamento } from "./extrato";

export interface Lancamento {
  id: string;
  origem: OrigemExtrato;
  tipo: TipoLancamento;
  valorCentavos: number;
  data: string;
  repasse: string | null;
  pedido: string | null;
  previstoPara: string | null;
  /** vínculo manual feito pelo lojista (pedido já resolvido) */
  pedidoVinculadoId?: string | null;
  /** conta (conexão) do lote, quando informada */
  integracaoId?: string | null;
}

export interface PedidoConc {
  id: string;
  /** "ifood" | "proprio" | ... (pedidos.origem) */
  canal: string;
  gateway: string | null;
  valorCentavos: number;
  /** null = taxa desconhecida. 0 = informada como zero. */
  taxaCentavos: number | null;
  /** taxa fixa da plataforma: também sai antes do repasse */
  comissaoCentavos?: number;
  /** textos que um extrato pode usar para citar o pedido */
  refs: string[];
  integracaoId?: string | null;
  /** quais dos refs são código curto (repete entre contas) */
  refsCurtos?: string[];
}

export interface Cobertura {
  origem: OrigemExtrato;
  ini: string;
  fim: string;
}

export type StatusRepasse = "conciliado" | "a_receber" | "vencido" | "diferenca" | "sem_vinculo" | "dados_insuficientes";
export const ROTULO_STATUS: Record<StatusRepasse, string> = {
  conciliado: "Conciliado",
  a_receber: "A receber",
  vencido: "Repasse vencido",
  diferenca: "Diferença a conferir",
  sem_vinculo: "Sem vínculo",
  dados_insuficientes: "Dados insuficientes",
};

export interface Repasse {
  integracaoId?: string | null;
  /** chave estável pra URL: "<origem>|<repasse>" ou "sv|<lancamento>" */
  id: string;
  origem: OrigemExtrato;
  chave: string | null;
  status: StatusRepasse;
  previstoPara: string | null;
  esperadoCentavos: number | null;
  esperadoFonte: "extrato" | "pedidos" | null;
  /** confirmado no extrato (repasse + taxa + estorno + ajuste); null se nada chegou */
  confirmadoCentavos: number | null;
  /** confirmado − esperado, com sinal; null quando um dos dois não existe */
  diferencaCentavos: number | null;
  composicao: { rotulo: string; centavos: number }[];
  pedidoIds: string[];
  lancamentoIds: string[];
  /** o extrato trouxe só o total: não sabemos quanto coube a cada pedido */
  semDistribuicao: boolean;
  /** o que falta saber, em palavras */
  faltando: string[];
  /** última data de lançamento de dinheiro (repasse) */
  dataRepasse: string | null;
}

const soma = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

/** Pedidos que o texto cita, no contexto da origem. Ambíguo (2 pedidos) = nenhum: nunca escolhe um. */
export function acharPedido(ref: string, origem: OrigemExtrato, pedidos: PedidoConc[], conta: string | null = null, variasContas = false): PedidoConc | null {
  const r = ref.trim().toLowerCase();
  if (!r) return null;
  const doCanal = pedidos.filter((p) => {
    if (origem === "ifood" || origem === "99food") return p.canal === origem;
    if (origem === "mercado_pago" || origem === "pagbank") return p.canal === "proprio" && p.gateway === origem;
    return true;
  });
  // extrato de uma conta só casa com pedido dela; sem a conta, numa loja com 2+ contas, código curto não basta
  const daConta = conta ? doCanal.filter((p) => p.integracaoId === conta) : doCanal;
  const semCurto = (origem === "ifood" || origem === "99food") && !conta && variasContas;
  const achados = daConta.filter((p) => p.refs.some((x) => x.toLowerCase() === r && !(semCurto && p.refsCurtos?.some((y) => y.toLowerCase() === r))));
  return achados.length === 1 ? achados[0] : null;
}

function coberto(origem: OrigemExtrato, data: string, coberturas: Cobertura[]) {
  return coberturas.some((c) => c.origem === origem && c.ini <= data && c.fim >= data);
}

export function conciliar(lancamentos: Lancamento[], pedidos: PedidoConc[], coberturas: Cobertura[], hoje: string, variasContas = false): Repasse[] {
  const porId = new Map(pedidos.map((p) => [p.id, p]));
  const grupos = new Map<string, Lancamento[]>();
  const soltos: Lancamento[] = [];
  for (const l of lancamentos) {
    if (l.repasse) {
      const k = l.integracaoId ? `${l.origem}:${l.integracaoId}|${l.repasse}` : `${l.origem}|${l.repasse}`;
      grupos.set(k, [...(grupos.get(k) ?? []), l]);
    } else soltos.push(l);
  }

  const saida: Repasse[] = [];
  for (const [id, ls] of grupos) {
    const origem = ls[0].origem;
    const chave = ls[0].repasse!;
    const pedidosDoGrupo = new Map<string, PedidoConc>();
    const naoAchados: string[] = [];
    for (const l of ls) {
      const p = l.pedidoVinculadoId ? porId.get(l.pedidoVinculadoId) : l.pedido ? acharPedido(l.pedido, origem, pedidos, l.integracaoId ?? null, variasContas) : null;
      if (p) pedidosDoGrupo.set(p.id, p);
      else if (l.pedido) naoAchados.push(l.pedido);
    }
    const previstos = ls.filter((l) => l.tipo === "previsto");
    const dinheiro = ls.filter((l) => l.tipo !== "previsto");
    const repasses = ls.filter((l) => l.tipo === "repasse");
    const faltando: string[] = [];

    let esperado: number | null = null;
    let fonte: Repasse["esperadoFonte"] = null;
    if (previstos.length > 0) {
      esperado = soma(previstos.map((l) => l.valorCentavos));
      fonte = "extrato";
    } else if (pedidosDoGrupo.size > 0) {
      const ps = [...pedidosDoGrupo.values()];
      const semTaxa = ps.filter((p) => p.taxaCentavos === null);
      if (semTaxa.length === 0) {
        esperado = soma(ps.map((p) => p.valorCentavos - p.taxaCentavos! - (p.comissaoCentavos ?? 0)));
        fonte = "pedidos";
      } else faltando.push(`taxa do gateway de ${semTaxa.length} ${semTaxa.length === 1 ? "pedido" : "pedidos"}`);
    } else faltando.push("valor esperado (nenhuma linha “previsto” e nenhum pedido citado)");
    if (naoAchados.length > 0) faltando.push(`pedido não encontrado: ${[...new Set(naoAchados)].slice(0, 3).join(", ")}`);

    const confirmado = repasses.length > 0 ? soma(dinheiro.map((l) => l.valorCentavos)) : null;
    const previstoPara = previstos.map((l) => l.previstoPara).concat(ls.map((l) => l.previstoPara)).filter((d): d is string => !!d).sort()[0] ?? null;
    const tipoSoma = (t: TipoLancamento) => soma(dinheiro.filter((l) => l.tipo === t).map((l) => l.valorCentavos));
    const composicao = [
      { rotulo: "Repasse recebido", centavos: tipoSoma("repasse") },
      { rotulo: "Taxas", centavos: tipoSoma("taxa") },
      { rotulo: "Estornos", centavos: tipoSoma("estorno") },
      { rotulo: "Ajustes", centavos: tipoSoma("ajuste") },
    ].filter((c) => c.centavos !== 0);
    const dif = confirmado !== null && esperado !== null ? confirmado - esperado : null;

    let status: StatusRepasse;
    if (confirmado !== null) {
      status = esperado === null ? "dados_insuficientes" : dif === 0 ? "conciliado" : "diferenca";
    } else if (esperado === null) {
      status = "dados_insuficientes";
    } else if (!previstoPara || previstoPara >= hoje) {
      status = "a_receber";
    } else if (coberto(origem, previstoPara, coberturas) && coberturas.some((c) => c.origem === origem && c.fim >= previstoPara)) {
      // venceu e o extrato cobre a data prevista: o dinheiro deveria estar lá
      status = "vencido";
    } else {
      status = "dados_insuficientes";
      faltando.push("extrato cobrindo a data prevista do repasse");
    }

    saida.push({
      id,
      integracaoId: ls[0].integracaoId ?? null,
      origem,
      chave,
      status,
      previstoPara,
      esperadoCentavos: esperado,
      esperadoFonte: fonte,
      confirmadoCentavos: confirmado,
      diferencaCentavos: dif,
      composicao,
      pedidoIds: [...pedidosDoGrupo.keys()],
      lancamentoIds: ls.map((l) => l.id),
      semDistribuicao: repasses.length > 0 && pedidosDoGrupo.size === 0 && previstos.length > 0,
      faltando,
      dataRepasse: repasses.map((l) => l.data).sort().at(-1) ?? null,
    });
  }

  // dinheiro que chegou sem repasse: só vira vínculo se citar um pedido que existe (um por linha)
  for (const l of soltos) {
    if (l.tipo === "previsto") continue;
    const p = l.pedidoVinculadoId ? porId.get(l.pedidoVinculadoId) : l.pedido ? acharPedido(l.pedido, l.origem, pedidos, l.integracaoId ?? null, variasContas) : null;
    saida.push({
      id: `sv|${l.id}`,
      integracaoId: l.integracaoId ?? null,
      origem: l.origem,
      chave: null,
      status: p ? "dados_insuficientes" : "sem_vinculo",
      previstoPara: null,
      esperadoCentavos: null,
      esperadoFonte: null,
      confirmadoCentavos: l.valorCentavos,
      diferencaCentavos: null,
      composicao: [{ rotulo: l.tipo === "repasse" ? "Crédito" : l.tipo, centavos: l.valorCentavos }],
      pedidoIds: p ? [p.id] : [],
      lancamentoIds: [l.id],
      semDistribuicao: false,
      faltando: p ? ["repasse ou valor esperado para comparar"] : ["pedido ou repasse que explique este lançamento"],
      dataRepasse: l.data,
    });
  }
  return saida.sort((a, b) => (b.previstoPara ?? b.dataRepasse ?? "").localeCompare(a.previstoPara ?? a.dataRepasse ?? ""));
}

export interface Indicadores {
  esperado: number;
  confirmado: number;
  aReceber: number;
  divergencia: number;
}

/** Cada repasse entra uma vez. Confirmado inclui o que chegou mesmo com diferença; a divergência aparece à parte. Divergência = soma dos módulos das diferenças (não deixa uma compensar a outra). */
export function indicadores(repasses: Repasse[]): Indicadores {
  let esperado = 0, confirmado = 0, aReceber = 0, divergencia = 0;
  for (const r of repasses) {
    if (r.esperadoCentavos !== null) esperado += r.esperadoCentavos;
    if ((r.status === "conciliado" || r.status === "diferenca") && r.confirmadoCentavos !== null) confirmado += r.confirmadoCentavos;
    if ((r.status === "a_receber" || r.status === "vencido") && r.esperadoCentavos !== null) aReceber += r.esperadoCentavos;
    if (r.status === "diferenca" && r.diferencaCentavos !== null) divergencia += Math.abs(r.diferencaCentavos);
  }
  return { esperado, confirmado, aReceber, divergencia };
}
