// Puro: cobertura e aviso de reposição de um produto. Sem imports de runtime, pra rodar com
// `node --experimental-strip-types`. Datas são dias "YYYY-MM-DD" já no fuso da loja.

export type Situacao = "divergencia" | "esgotado" | "repor_hoje" | "repor_breve" | "ok" | "insuficiente";

export const JANELA_DIAS = 15;
export const MIN_DIAS_OBSERVADOS = 3;
const AVISO_BREVE_DIAS = 3;

export interface EntradaPrevisao {
  saldo: number;
  reservado: number;
  minimo: number | null;
  prazoDias: number | null;
  /** unidades vendidas por dia (vendas válidas e vinculadas ao produto) */
  vendasPorDia: Record<string, number>;
  /** dias inteiros em que o produto estava sem saldo */
  diasSemSaldo: string[];
  /** 7 posições, 0 = domingo. null = loja sem horário cadastrado (todos os dias contam) */
  diasAbertos: boolean[] | null;
  /** primeiro dia em que existe dado deste produto */
  inicioDados: string;
  hoje: string;
  /** há venda de canal externo sem vínculo na janela */
  canalSemVinculo: boolean;
}

export interface Previsao {
  situacao: Situacao;
  disponivel: number;
  consumo: number;
  diasObservados: number;
  mediaDia: number | null;
  coberturaDias: number | null;
  cobertura: string;
  motivo: string;
  /** condições que enfraquecem a estimativa */
  avisos: string[];
  /** até que dia o pedido ao fornecedor precisa sair (ordena a tela); null = sem prazo calculável */
  agirAte: string | null;
}

export function somarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const diaDaSemana = (dia: string) => new Date(`${dia}T12:00:00Z`).getUTCDay();
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function textoCobertura(dias: number): string {
  if (dias < 1) return "menos de 1 dia";
  if (dias > 90) return "mais de 90 dias";
  const piso = Math.floor(dias);
  const teto = Math.ceil(dias);
  return piso === teto ? plural(piso, "dia", "dias") : `${piso} a ${teto} dias`;
}

/** Primeiro dia de operação (a partir de hoje) que o estoque não cobre por inteiro. */
function diaDaFalta(hoje: string, cobertura: number, abertos: boolean[] | null): string {
  let restantes = Math.floor(cobertura);
  let dia = hoje;
  for (let i = 0; i < 800; i++) {
    if (!abertos || abertos[diaDaSemana(dia)]) {
      if (restantes === 0) return dia;
      restantes--;
    }
    dia = somarDias(dia, 1);
  }
  return dia;
}

export function prever(e: EntradaPrevisao): Previsao {
  const abertos = e.diasAbertos?.some(Boolean) ? e.diasAbertos : null;
  const disponivel = e.saldo - e.reservado;
  const janela = somarDias(e.hoje, -JANELA_DIAS);
  const inicio = e.inicioDados > janela ? e.inicioDados : janela;
  const semSaldo = new Set(e.diasSemSaldo);

  let consumo = 0;
  let diasObservados = 0;
  // hoje fica de fora: o dia ainda não terminou
  for (let dia = inicio; dia < e.hoje; dia = somarDias(dia, 1)) {
    const vendido = e.vendasPorDia[dia] ?? 0;
    if (vendido === 0 && semSaldo.has(dia)) continue;
    if (vendido === 0 && abertos && !abertos[diaDaSemana(dia)]) continue;
    consumo += vendido;
    diasObservados++;
  }

  const suficiente = diasObservados >= MIN_DIAS_OBSERVADOS && consumo > 0;
  const mediaDia = suficiente ? consumo / diasObservados : null;
  const coberturaDias = mediaDia ? Math.max(0, disponivel) / mediaDia : null;

  const avisos: string[] = [];
  if (e.canalSemVinculo) avisos.push("Histórico parcial: há vendas do iFood sem vínculo com o cardápio.");
  if (suficiente && inicio > janela) avisos.push(`Histórico parcial: só ${plural(diasObservados, "dia de operação observado", "dias de operação observados")}.`);
  if (!abertos) avisos.push("Loja sem horário cadastrado: todos os dias contam como dias de operação.");

  const base = {
    disponivel,
    consumo,
    diasObservados,
    mediaDia,
    coberturaDias,
    avisos,
    cobertura: coberturaDias === null ? "Histórico insuficiente" : textoCobertura(coberturaDias),
  };
  const unidades = plural(Math.max(0, disponivel), "unidade disponível", "unidades disponíveis");
  const partes = [unidades];
  if (coberturaDias !== null) partes.push(`cobertura estimada de ${textoCobertura(coberturaDias)} de operação`);
  if (e.prazoDias !== null) partes.push(`reposição leva ${plural(e.prazoDias, "dia", "dias")}`);

  if (e.saldo < 0) {
    return { ...base, situacao: "divergencia", agirAte: e.hoje, motivo: `Foram vendidas ${plural(-e.saldo, "unidade", "unidades")} além do saldo. Confira o estoque.` };
  }
  if (disponivel <= 0) {
    return { ...base, situacao: "esgotado", agirAte: e.hoje, motivo: e.reservado > 0 ? "Todas as unidades estão reservadas por pedidos aguardando pagamento." : "Sem unidades disponíveis." };
  }

  let agirAte: string | null = null;
  if (coberturaDias !== null && e.prazoDias !== null) {
    agirAte = somarDias(diaDaFalta(e.hoje, coberturaDias, abertos), -e.prazoDias);
    if (agirAte < e.hoje) agirAte = e.hoje;
  }

  if (e.minimo !== null && disponivel <= e.minimo) {
    return { ...base, situacao: "repor_hoje", agirAte: e.hoje, motivo: `${partes.join(" · ")} · estoque mínimo é ${e.minimo}` };
  }
  if (agirAte !== null) {
    const situacao: Situacao = agirAte <= e.hoje ? "repor_hoje" : agirAte <= somarDias(e.hoje, AVISO_BREVE_DIAS) ? "repor_breve" : "ok";
    return { ...base, situacao, agirAte, motivo: partes.join(" · ") };
  }
  if (!suficiente) {
    return { ...base, situacao: "insuficiente", agirAte: null, motivo: `${unidades} · ainda não há vendas suficientes para estimar a cobertura` };
  }
  return { ...base, situacao: "ok", agirAte: null, motivo: `${partes.join(" · ")} · cadastre o prazo de reposição para saber quando pedir` };
}

const PESO: Record<Situacao, number> = { divergencia: 0, esgotado: 1, repor_hoje: 2, repor_breve: 3, ok: 4, insuficiente: 5 };

/** Ordem da tela Reposição: prazo de ação mais curto primeiro. */
export function compararPorAcao(a: Previsao, b: Previsao): number {
  const da = a.agirAte ?? "9999";
  const db = b.agirAte ?? "9999";
  if (da !== db) return da < db ? -1 : 1;
  return PESO[a.situacao] - PESO[b.situacao] || (a.coberturaDias ?? Infinity) - (b.coberturaDias ?? Infinity);
}
